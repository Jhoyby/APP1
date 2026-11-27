import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ContributionRow, CycleRow, DatabaseService, DebtRow, UserRow, isoNow, uid } from '../database/database.service';
import { interestFor, prorataShare, sumCents } from '../common/money';
import { MailService } from '../mail/mail.service';

const endOfMonthUtc = (date: Date): Date => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 23, 59, 59, 999));
const periodKey = (date: Date): string => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
const addMonths = (date: Date, months: number): Date => {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  result.setUTCDate(Math.min(day, new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate()));
  return result;
};
const dayOnly = (iso: string): string => iso.slice(0, 10);

@Injectable()
export class FinanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly mailService: MailService = new MailService(db),
  ) {}

  // ---------------------------------------------------------------- cycles

  cycles(): CycleRow[] {
    return this.db.all<CycleRow>('SELECT * FROM FiscalCycles ORDER BY start_date DESC');
  }

  activeCycle(): CycleRow {
    const cycle = this.db.one<CycleRow>("SELECT * FROM FiscalCycles WHERE status = 'ACTIVE' ORDER BY start_date DESC LIMIT 1");
    if (!cycle) throw new BadRequestException('Aucun exercice actif. Contactez l\'administrateur.');
    return cycle;
  }

  cycle(id?: string): CycleRow {
    return id ? this.db.one<CycleRow>('SELECT * FROM FiscalCycles WHERE id = ?', id) || this.activeCycle() : this.activeCycle();
  }

  cycleProgress(cycle: CycleRow): { currentMonth: number; daysRemaining: number; progressPct: number } {
    const now = new Date();
    const start = new Date(cycle.start_date);
    const end = Date.parse(cycle.end_date);
    const elapsedMonths =
      (now.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      now.getUTCMonth() -
      start.getUTCMonth() +
      (now.getUTCDate() >= start.getUTCDate() ? 1 : 0);
    return {
      currentMonth: Math.max(1, Math.min(12, elapsedMonths)),
      daysRemaining: Math.max(0, Math.ceil((end - now.getTime()) / 86400000)),
      progressPct: Math.max(0, Math.min(100, Math.round(((now.getTime() - start.getTime()) / (end - start.getTime())) * 100))),
    };
  }

  /** Cycle exposé à l'API : clés camelCase pour correspondre au contrat front. */
  presentCycle(cycle: CycleRow) {
    return {
      id: cycle.id,
      name: cycle.name,
      startDate: cycle.start_date,
      endDate: cycle.end_date,
      status: cycle.status,
      interestRateBps: cycle.interest_rate_bps,
      ...this.cycleProgress(cycle),
    };
  }

  // ------------------------------------------------------------- savings

  savingsFor(userId: string, cycleId: string) {
    const user = this.findUser(userId);
    const contributions = this.db.all<ContributionRow>(
      'SELECT * FROM Contributions WHERE user_id = ? AND cycle_id = ? ORDER BY payment_date ASC',
      [userId, cycleId],
    );
    const savingsRows = contributions.filter((row) => row.fund_type === 'SAVINGS');
    const capitalCents = sumCents(savingsRows.map((row) => row.amount_paid_cents));
    const socialCents = sumCents(contributions.filter((row) => row.fund_type === 'SOCIAL').map((row) => row.amount_paid_cents));
    const perMonth = new Map<number, number>();
    for (const row of savingsRows) perMonth.set(row.month_number, (perMonth.get(row.month_number) || 0) + row.amount_paid_cents);
    const paidMonths = [...perMonth.values()].filter(
      (amount) => user.monthly_commitment_cents === 0 || amount >= user.monthly_commitment_cents,
    ).length;
    const monthsLeft = Math.max(0, 12 - paidMonths);
    const monthlyTotalCents = user.monthly_commitment_cents + user.social_fund_cents;
    return {
      capitalCents,
      socialCents,
      paidMonths,
      monthsLeft,
      remainingCents: monthsLeft * monthlyTotalCents,
      progressPct: Math.round((paidMonths / 12) * 100),
      contributions: contributions.map((row) => ({
        id: row.id,
        month: row.month_number,
        amount: row.amount_paid_cents / 100,
        fundType: row.fund_type,
        date: row.payment_date,
      })),
    };
  }

  // ---------------------------------------------------------------- debts

  debtsFor(userId: string, cycleId: string) {
    const cycle = this.cycle(cycleId);
    return this.db
      .all<DebtRow>('SELECT * FROM Debts WHERE user_id = ? AND cycle_id = ? ORDER BY created_at DESC', [userId, cycleId])
      .map((debt) => this.presentDebt(debt, cycle.interest_rate_bps));
  }

  presentDebt(debt: DebtRow, rateBps: number) {
    const nextInterest = debt.status === 'ACTIVE' ? interestFor(debt.current_balance_cents, rateBps) : 0;
    return {
      id: debt.id,
      initialPrincipal: debt.initial_principal_cents / 100,
      balance: debt.current_balance_cents / 100,
      accruedInterest: debt.accrued_interest_cents / 100,
      nextMonthInterest: nextInterest / 100,
      nextMonthAmount: (debt.current_balance_cents + nextInterest) / 100,
      status: debt.status,
      createdAt: debt.created_at,
      lastCompoundedAt: debt.last_compounded_at,
      monthsCompounded: debt.last_compounded_period || null,
    };
  }

  findDebt(id: string): DebtRow {
    const debt = this.db.one<DebtRow>('SELECT * FROM Debts WHERE id = ?', id);
    if (!debt) throw new NotFoundException('Dette introuvable.');
    return debt;
  }

  issueDebt(memberId: string, principalCents: number, adminId: string, cycleId?: string): ReturnType<FinanceService['presentDebt']> {
    if (!Number.isSafeInteger(principalCents) || principalCents <= 0) throw new BadRequestException('Le montant du prêt doit être positif.');
    const member = this.findUser(memberId);
    if (member.role !== 'MEMBER') throw new BadRequestException('Un prêt ne peut être accordé qu’à un membre.');
    const cycle = this.cycle(cycleId);
    if (cycle.status !== 'ACTIVE') throw new BadRequestException('Impossible d’accorder un prêt sur un exercice clôturé.');
    const debt: DebtRow = {
      id: uid(),
      user_id: memberId,
      cycle_id: cycle.id,
      initial_principal_cents: principalCents,
      current_balance_cents: principalCents,
      accrued_interest_cents: 0,
      last_compounded_at: null,
      last_compounded_period: null,
      status: 'ACTIVE',
      created_at: isoNow(),
    };
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO Debts (id, user_id, cycle_id, initial_principal_cents, current_balance_cents, accrued_interest_cents,
          last_compounded_at, last_compounded_period, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [debt.id, debt.user_id, debt.cycle_id, debt.initial_principal_cents, debt.current_balance_cents, 0, null, null, 'ACTIVE', debt.created_at],
      );
      this.addLedger({
        userId: memberId,
        cycleId: cycle.id,
        debtId: debt.id,
        type: 'DEBT_ISSUED',
        amountCents: principalCents,
        balanceAfterCents: -principalCents,
        description: `Octroi d’un prêt de ${(principalCents / 100).toFixed(2)} FC`,
        recordedBy: adminId,
      });
      this.addAudit(adminId, 'DEBT_ISSUED', memberId, { amount: principalCents / 100, debtId: debt.id });
      this.addNotification(memberId, cycle.id, 'DEBT', 'Nouveau prêt', `Un prêt de ${(principalCents / 100).toFixed(2)} FC vous a été accordé.`, null);
      this.mailService.enqueue({
        kind: 'DEBT',
        recipientPhone: member.phone_number,
        recipientEmail: member.email_address,
        recipientName: member.full_name,
        vars: { name: member.full_name, amount: (principalCents / 100).toFixed(2), balance: '0' },
      });
    });
    return this.presentDebt(debt, cycle.interest_rate_bps);
  }

  repayDebt(debtId: string, amountCents: number, adminId: string) {
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new BadRequestException('Le montant du remboursement doit être positif.');
    const result = this.db.transaction(() => {
      const debt = this.findDebt(debtId);
      if (debt.status !== 'ACTIVE') throw new BadRequestException('Cette dette n’est plus active.');
      if (amountCents > debt.current_balance_cents) throw new BadRequestException('Le remboursement dépasse le solde dû.');
      const remaining = debt.current_balance_cents - amountCents;
      const status = remaining === 0 ? 'PAID_OFF' : 'ACTIVE';
      this.db.run('UPDATE Debts SET current_balance_cents = ?, status = ? WHERE id = ?', [remaining, status, debtId]);
      this.addLedger({
        userId: debt.user_id,
        cycleId: debt.cycle_id,
        debtId,
        type: 'DEBT_REPAYMENT',
        amountCents,
        balanceAfterCents: remaining,
        description: `Remboursement ${status === 'PAID_OFF' ? 'total' : 'partiel'} — solde restant ${(remaining / 100).toFixed(2)} FC`,
        recordedBy: adminId,
      });
      this.addAudit(adminId, 'DEBT_REPAYMENT', debt.user_id, { amount: amountCents / 100, remaining: remaining / 100, debtId });
      if (status === 'PAID_OFF') {
        this.addNotification(debt.user_id, debt.cycle_id, 'DEBT', 'Dette soldée', 'Votre dette a été entièrement remboursée. Félicitations !', null);
      }
      return { repaid: amountCents / 100, remaining: remaining / 100, status };
    });
    return result;
  }

  /** Application mensuelle des 10 % (intérêts composés), idempotente par période. */
  applyMonthlyInterest(cycleId?: string, period = periodKey(new Date())) {
    const cycle = this.cycle(cycleId);
    const result = this.db.transaction(() => {
      const debts = this.db.all<DebtRow>(
        "SELECT * FROM Debts WHERE cycle_id = ? AND status = 'ACTIVE' AND current_balance_cents > 0 AND (last_compounded_period IS NULL OR last_compounded_period < ?)",
        [cycle.id, period],
      );
      let applied = 0;
      let interestTotal = 0;
      for (const debt of debts) {
        const interest = interestFor(debt.current_balance_cents, cycle.interest_rate_bps);
        if (interest <= 0) continue;
        const balance = debt.current_balance_cents + interest;
        this.db.run(
          `UPDATE Debts SET current_balance_cents = ?, accrued_interest_cents = accrued_interest_cents + ?,
            last_compounded_at = ?, last_compounded_period = ? WHERE id = ?`,
          [balance, interest, isoNow(), period, debt.id],
        );
        this.addLedger({
          userId: debt.user_id,
          cycleId: cycle.id,
          debtId: debt.id,
          type: 'INTEREST_APPLIED',
          amountCents: interest,
          balanceAfterCents: balance,
          description: `Intérêts composés du mois (${(cycle.interest_rate_bps / 100).toFixed(0)} %) — nouveau solde ${(balance / 100).toFixed(2)} FC`,
        });
        this.addAudit(null, 'INTEREST_APPLIED', debt.user_id, { interest: interest / 100, balance: balance / 100, debtId: debt.id, period });
        applied += 1;
        interestTotal += interest;
      }
      return { applied, interestTotal: interestTotal / 100, period, cycleId: cycle.id };
    });
    return result;
  }

  /** Notifications préventives 5 jours avant l'échéance mensuelle. */
  generateReminders(now = new Date()): number {
    const cycle = this.activeCycle();
    const due = endOfMonthUtc(now);
    const daysLeft = Math.ceil((due.getTime() - now.getTime()) / 86400000);
    if (daysLeft !== 5) return 0;
    const dueDate = dayOnly(due.toISOString());
    const title = 'Échéance dans 5 jours';
    return this.db.transaction(() => {
      let created = 0;
      const debts = this.db.all<DebtRow>('SELECT * FROM Debts WHERE status = ? AND current_balance_cents > 0', 'ACTIVE');
      for (const debt of debts) {
        const next = debt.current_balance_cents + interestFor(debt.current_balance_cents, cycle.interest_rate_bps);
        const message = `Sans paiement d’ici le ${dueDate}, votre dette de ${(debt.current_balance_cents / 100).toFixed(2)} FC passera à ${(next / 100).toFixed(2)} FC.`;
        const exists = this.db.one(
          'SELECT id FROM Notifications WHERE user_id = ? AND type = ? AND due_date = ? AND message = ?',
          [debt.user_id, 'REMINDER', dueDate, message],
        );
        if (!exists) {
          this.addNotification(debt.user_id, debt.cycle_id, 'REMINDER', title, message, dueDate);
          const member = this.db.one<UserRow>('SELECT * FROM Users WHERE id = ?', debt.user_id);
          if (member?.is_active) {
            this.mailService.enqueue({
              kind: 'REMINDER_DETTE',
              recipientPhone: member.phone_number,
              recipientEmail: member.email_address,
              recipientName: member.full_name,
              vars: { name: member.full_name, amount: (debt.current_balance_cents / 100).toFixed(2), balance: (debt.current_balance_cents / 100).toFixed(2) },
            });
          }
          created += 1;
        }
      }
      const members = this.db.all<UserRow>("SELECT * FROM Users WHERE role = 'MEMBER' AND is_active = 1");
      for (const member of members) {
        const savings = this.savingsFor(member.id, cycle.id);
        if (savings.monthsLeft <= 0) continue;
        const message = `N’oubliez pas votre cotisation mensuelle avant le ${dueDate}. Progression : ${savings.paidMonths}/12 mois.`;
        const exists = this.db.one(
          'SELECT id FROM Notifications WHERE user_id = ? AND type = ? AND due_date = ? AND message = ?',
          [member.id, 'REMINDER', dueDate, message],
        );
        if (!exists) {
          this.addNotification(member.id, cycle.id, 'REMINDER', title, message, dueDate);
          this.mailService.enqueue({
            kind: 'REMINDER_COTISATION',
            recipientPhone: member.phone_number,
            recipientEmail: member.email_address,
            recipientName: member.full_name,
            vars: { name: member.full_name, month: this.cycleProgress(cycle).currentMonth },
          });
          created += 1;
        }
      }
      return created;
    });
  }

  // -------------------------------------------------------- contributions

  recordContribution(input: {
    memberId: string;
    monthNumber: number;
    amount: number;
    fundType?: 'SAVINGS' | 'SOCIAL';
    paymentDate?: string;
    adminId: string;
    requireAcceptance?: boolean;
  }) {
    const { memberId, monthNumber, amount, fundType = 'SAVINGS', adminId } = input;
    if (!Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12) throw new BadRequestException('Le mois doit être compris entre 1 et 12.');
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new BadRequestException('Le montant doit être positif.');
    const member = this.findUser(memberId);
    if (member.role !== 'MEMBER' || !member.is_active) throw new BadRequestException('Membre invalide ou suspendu.');
    const cycle = this.activeCycle();
    if (cycle.status !== 'ACTIVE') throw new BadRequestException('L’exercice est clôturé : les cotisations sont gelées.');
    const paymentDate = input.paymentDate ? new Date(input.paymentDate).toISOString() : isoNow();
    if (Number.isNaN(Date.parse(paymentDate))) throw new BadRequestException('Date de paiement invalide.');
    const requireAcceptance = !!input.requireAcceptance;
    const result = this.db.transaction(() => {
      if (requireAcceptance) {
        const pendingId = uid();
        this.db.run(
          `INSERT INTO PendingContributions (id, user_id, cycle_id, month_number, amount_paid_cents, status, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?)`,
          [pendingId, memberId, cycle.id, monthNumber, amount, adminId, isoNow()],
        );
        this.addAudit(adminId, 'CONTRIBUTION_RECORDED', memberId, {
          month: monthNumber,
          amount: amount / 100,
          fundType,
          requireAcceptance: true,
          pendingId,
        });
        this.addNotification(
          memberId,
          cycle.id,
          'PENDING_PAYMENT',
          'Validation de paiement',
          `Confirmez votre cotisation : ${(amount / 100).toFixed(2)} FC au mois ${monthNumber} (épargne).`,
          null,
        );
        this.mailService.enqueue({
          kind: 'CONTRIBUTION',
          recipientPhone: member.phone_number,
          recipientEmail: member.email_address,
          recipientName: member.full_name,
          vars: {
            name: member.full_name,
            amount: (amount / 100).toFixed(2),
            month: monthNumber,
            balance: undefined,
          },
        });
        return { id: pendingId, month: monthNumber, amount: amount / 100, fundType, date: paymentDate, requireAcceptance: true, pendingId };
      }

      const id = uid();
      this.db.run(
        `INSERT INTO Contributions (id, user_id, cycle_id, month_number, amount_paid_cents, fund_type, payment_date, recorded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, memberId, cycle.id, monthNumber, amount, fundType, paymentDate, adminId, isoNow()],
      );
      const savings = this.savingsFor(memberId, cycle.id);
      this.addLedger({
        userId: memberId,
        cycleId: cycle.id,
        type: fundType === 'SOCIAL' ? 'SOCIAL_FUND' : 'CONTRIBUTION',
        amountCents: amount,
        balanceAfterCents: savings.capitalCents,
        description: `Cotisation mois ${monthNumber} (${fundType === 'SOCIAL' ? 'fonds social' : 'épargne'})`,
        recordedBy: adminId,
      });
      this.addAudit(adminId, 'CONTRIBUTION_RECORDED', memberId, { month: monthNumber, amount: amount / 100, fundType });
      this.addNotification(memberId, cycle.id, 'CONTRIBUTION', 'Cotisation enregistrée', `${(amount / 100).toFixed(2)} FC versés au mois ${monthNumber}.`, null);
      this.mailService.enqueue({
        kind: 'CONTRIBUTION',
        recipientPhone: member.phone_number,
        recipientEmail: member.email_address,
        recipientName: member.full_name,
        vars: { name: member.full_name, amount: (amount / 100).toFixed(2), month: monthNumber, balance: (savings.capitalCents / 100).toFixed(2) },
      });
      return { id, month: monthNumber, amount: amount / 100, fundType, date: paymentDate, requireAcceptance: false };
    });
    return result;
  }

  /** Retourne les contributions péndendés d’un membre (validation à confirmer). */
  pendingContributions(userId: string) {
    const cycle = this.activeCycle();
    return this.db
      .all<{
        id: string;
        userId: string;
        memberCode: string;
        fullName: string;
        month: number;
        amount: number;
        createdAt: string;
      }>(
        `SELECT p.id, p.user_id AS userId, p.month_number AS month, p.amount_paid_cents AS amount, p.created_at AS createdAt,
                u.member_code AS memberCode, u.full_name AS fullName
         FROM PendingContributions p JOIN Users u ON u.id = p.user_id
         WHERE p.user_id = ? AND p.cycle_id = ? AND p.status = 'PENDING'
         ORDER BY p.month_number ASC, p.created_at DESC`,
        [userId, cycle.id],
      )
      .map((row) => ({
        id: row.id,
        userId: row.userId,
        memberCode: row.memberCode,
        fullName: row.fullName,
        month: row.month,
        amount: row.amount / 100,
        createdAt: row.createdAt,
      }));
  }

  /** Membre accepte une contribution en attente : écrit le mouvement dans le grand livre. */
  acceptContribution(userId: string, pendingId: string) {
    const pending = this.db.one<{ id: string; user_id: string; cycle_id: string; month_number: number; amount_paid_cents: number; status: string }>(
      'SELECT * FROM PendingContributions WHERE id = ? AND status = \'PENDING\'',
      pendingId,
    );
    if (!pending) throw new BadRequestException('Cette contribution n’est plus en attente.');
    if (pending.user_id !== userId) throw new BadRequestException('Contribution introuvable.');
    const member = this.findUser(userId);
    if (member.role !== 'MEMBER' || !member.is_active) throw new BadRequestException('Membre invalide ou suspendu.');
    const cycle = this.cycle(pending.cycle_id);
    if (cycle.status !== 'ACTIVE') throw new BadRequestException('L’exercice est clôturé : les cotisations sont gelées.');

    const result = this.db.transaction(() => {
      this.db.run("UPDATE PendingContributions SET status = 'ACCEPTED', created_at = created_at WHERE id = ?", [pendingId]);
      const contributionId = uid();
      this.db.run(
        `INSERT INTO Contributions (id, user_id, cycle_id, month_number, amount_paid_cents, fund_type, payment_date, recorded_by, created_at)
         VALUES (?, ?, ?, ?, ?, 'SAVINGS', ?, NULL, ?)`,
        [contributionId, userId, pending.cycle_id, pending.month_number, pending.amount_paid_cents, isoNow(), isoNow()],
      );
      const savings = this.savingsFor(userId, pending.cycle_id);
      this.addLedger({
        userId,
        cycleId: pending.cycle_id,
        type: 'CONTRIBUTION',
        amountCents: pending.amount_paid_cents,
        balanceAfterCents: savings.capitalCents,
        description: `Cotisation mois ${pending.month_number} (épargne)`,
        recordedBy: null,
      });
      this.addAudit(null, 'CONTRIBUTION_ACCEPTED', userId, { month: pending.month_number, amount: pending.amount_paid_cents / 100, contributionId });
      this.addNotification(userId, pending.cycle_id, 'CONTRIBUTION', 'Cotisation enregistrée', `Votre cotisation de ${(pending.amount_paid_cents / 100).toFixed(2)} FC au mois ${pending.month_number} est enregistrée.`, null);
      return { id: contributionId, month: pending.month_number, amount: pending.amount_paid_cents / 100 };
    });
    return result;
  }

  /** Membre refuse la contribution en attente. */
  refuseContribution(userId: string, pendingId: string) {
    const pending = this.db.one<{ id: string; user_id: string }>("SELECT id, user_id FROM PendingContributions WHERE id = ? AND status = 'PENDING'", pendingId);
    if (!pending || pending.user_id !== userId) throw new BadRequestException('Contribution introuvable.');
    this.db.run("UPDATE PendingContributions SET status = 'REFUSED' WHERE id = ?", [pendingId]);
    this.addNotification(
      userId,
      this.activeCycle().id,
      'CONTRIBUTION',
      'Demande abandonnée',
      'La validation de votre cotisation a été annulée. Vous pouvez proposer un nouveau montant depuis le tableau de bord.',
      null,
    );
    return { id: pendingId };
  }

  // -------------------------------------------------------------- closing

  closePreview(cycleId?: string) {
    const cycle = this.cycle(cycleId);
    const members = this.db.all<UserRow>("SELECT * FROM Users WHERE role = 'MEMBER' ORDER BY member_code ASC");
    const totalInterestCents = sumCents(
      this.db.all<{ accrued_interest_cents: number }>('SELECT accrued_interest_cents FROM Debts WHERE cycle_id = ?', cycle.id).map((row) => row.accrued_interest_cents),
    );
    const savings = new Map<string, ReturnType<FinanceService['savingsFor']>>();
    let totalSavingsCents = 0;
    for (const member of members) {
      const value = this.savingsFor(member.id, cycle.id);
      savings.set(member.id, value);
      totalSavingsCents += value.capitalCents;
    }
    const debtByUser = new Map<string, number>();
    for (const row of this.db.all<{ user_id: string; balance: number }>(
      "SELECT user_id, SUM(current_balance_cents) AS balance FROM Debts WHERE cycle_id = ? AND status = 'ACTIVE' GROUP BY user_id",
      cycle.id,
    )) {
      debtByUser.set(row.user_id, row.balance);
    }
    const lines = members
      .map((member) => {
        const memberSavings = savings.get(member.id)!;
        const capitalCents = memberSavings.capitalCents;
        const dividendCents = prorataShare(capitalCents, totalSavingsCents, totalInterestCents);
        const debtCents = debtByUser.get(member.id) || 0;
        return {
          userId: member.id,
          memberCode: member.member_code,
          fullName: member.full_name,
          paidMonths: memberSavings.paidMonths,
          capital: capitalCents / 100,
          dividend: dividendCents / 100,
          debtDeducted: debtCents / 100,
          net: (capitalCents + dividendCents - debtCents) / 100,
        };
      })
      .filter((line) => line.capital > 0 || line.debtDeducted > 0);
    return {
      cycle: this.presentCycle(cycle),
      totals: {
        members: lines.length,
        totalSavings: totalSavingsCents / 100,
        totalInterest: totalInterestCents / 100,
        totalDebt: sumCents([...debtByUser.values()]) / 100,
        totalPayout: sumCents(lines.map((line) => Math.round(line.net * 100))) / 100,
      },
      members: lines,
      generatedAt: isoNow(),
    };
  }

  closeCycle(cycleId?: string, adminId?: string) {
    const cycle = this.cycle(cycleId);
    if (cycle.status === 'CLOSED') throw new BadRequestException('Cet exercice est déjà clôturé.');
    const report = this.closePreview(cycle.id);
    const result = this.db.transaction(() => {
      for (const line of report.members) {
        const capitalCents = Math.round(line.capital * 100);
        const dividendCents = Math.round(line.dividend * 100);
        const debtCents = Math.round(line.debtDeducted * 100);
        const netCents = capitalCents + dividendCents - debtCents;
        this.db.run(
          `INSERT INTO Payouts (id, cycle_id, user_id, capital_cents, dividend_cents, debt_deducted_cents, net_cents, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [uid(), cycle.id, line.userId, capitalCents, dividendCents, debtCents, netCents, isoNow()],
        );
        this.addLedger({
          userId: line.userId,
          cycleId: cycle.id,
          type: 'FINAL_PAYOUT',
          amountCents: netCents,
          balanceAfterCents: 0,
          description: `Clôture ${cycle.name} — capital ${(capitalCents / 100).toFixed(2)} FC, dividende ${(dividendCents / 100).toFixed(2)} FC, dette déduite ${(debtCents / 100).toFixed(2)} FC`,
          recordedBy: adminId || null,
        });
        this.addAudit(adminId || null, 'CYCLE_CLOSED', line.userId, { net: netCents / 100, cycleId: cycle.id });
        this.addNotification(
          line.userId,
          cycle.id,
          'PAYOUT',
          'Résultat de l’exercice',
          `Votre part finale est de ${(netCents / 100).toFixed(2)} FC (capital + dividende - dette).`,
          cycle.end_date,
        );
        const member = this.db.one<UserRow>('SELECT * FROM Users WHERE id = ?', line.userId);
        if (member?.is_active) {
          this.mailService.enqueue({
            kind: 'PAYOUT',
            recipientPhone: member.phone_number,
            recipientEmail: member.email_address,
            recipientName: member.full_name,
            vars: { name: member.full_name, amount: (netCents / 100).toFixed(2) },
          });
        }
      }
      this.db.run("UPDATE Debts SET status = 'DEDUCTED_AT_CLOSING' WHERE cycle_id = ? AND status = 'ACTIVE'", cycle.id);
      this.db.run("UPDATE FiscalCycles SET status = 'CLOSED', closed_at = ? WHERE id = ?", [isoNow(), cycle.id]);
      const start = new Date(Date.parse(cycle.end_date) + 86400000);
      const next: CycleRow = {
        id: uid(),
        name: `Exercice ${start.getUTCFullYear()}-${start.getUTCFullYear() + 1}`,
        start_date: start.toISOString(),
        end_date: addMonths(start, 12).toISOString(),
        interest_rate_bps: cycle.interest_rate_bps,
        status: 'ACTIVE',
        closed_at: null,
        created_at: isoNow(),
      };
      this.db.run(
        `INSERT INTO FiscalCycles (id, name, start_date, end_date, interest_rate_bps, status, closed_at, created_at)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', NULL, ?)`,
        [next.id, next.name, next.start_date, next.end_date, next.interest_rate_bps, next.created_at],
      );
      return { ...report, nextCycle: next };
    });
    return result;
  }

  /** CSV d’export des cotisations de l’exercice (date, membre, mois, montant, type). */
  contributionsCsv(cycleId?: string): string {
    const cycle = this.cycle(cycleId);
    const rows = this.db.all<{ member_code: string; month_number: number; amount_paid_cents: number; fund_type: string; payment_date: string }>(
      `SELECT u.member_code, c.month_number, c.amount_paid_cents, c.fund_type, c.payment_date
       FROM Contributions c JOIN Users u ON u.id = c.user_id
       WHERE c.cycle_id = ? ORDER BY c.payment_date, c.created_at`,
      cycle.id,
    );
    const header = ['Date', 'Membre', 'Mois', 'Montant (FC)', 'Type'];
    const lines = rows.map((row) =>
      [
        row.payment_date.slice(0, 10),
        row.member_code,
        String(row.month_number),
        (row.amount_paid_cents / 100).toFixed(2),
        row.fund_type === 'SOCIAL' ? 'Fonds social' : 'Épargne',
      ]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(';'),
    );
    return ['\uFEFF' + header.map((h) => `"${h}"`).join(';'), ...lines].join('\r\n');
  }

  // ------------------------------------------------------------ dashboards

  memberDashboard(userId: string) {
    const user = this.findUser(userId);
    const cycle = this.activeCycle();
    const savings = this.savingsFor(userId, cycle.id);
    const debts = this.debtsFor(userId, cycle.id);
    const totalSavingsCents = this.db
      .all<{ total: number }>("SELECT COALESCE(SUM(amount_paid_cents), 0) AS total FROM Contributions WHERE cycle_id = ? AND fund_type = 'SAVINGS'", cycle.id)
      .reduce((_, row) => row.total, 0);
    const totalInterestCents = sumCents(
      this.db.all<{ accrued_interest_cents: number }>('SELECT accrued_interest_cents FROM Debts WHERE cycle_id = ?', cycle.id).map((row) => row.accrued_interest_cents),
    );
    const debtTotalCents = sumCents(debts.filter((debt) => debt.status === 'ACTIVE').map((debt) => Math.round(debt.balance * 100)));
    const dividendCents = prorataShare(savings.capitalCents, totalSavingsCents, totalInterestCents);
    return {
      member: {
        id: user.id,
        memberCode: user.member_code,
        fullName: user.full_name,
        monthlyCommitment: user.monthly_commitment_cents / 100,
        socialFund: user.social_fund_cents / 100,
      },
      cycle: this.presentCycle(cycle),
      savings,
      debts,
      estimation: {
        capital: savings.capitalCents / 100,
        dividend: dividendCents / 100,
        totalInterest: totalInterestCents / 100,
        totalSavings: totalSavingsCents / 100,
        debt: debtTotalCents / 100,
        net: (savings.capitalCents + dividendCents - debtTotalCents) / 100,
      },
      notifications: this.db.all('SELECT * FROM Notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20', userId).map(this.presentNotification),
      ledger: this.db.all('SELECT * FROM TransactionsLedger WHERE user_id = ? ORDER BY created_at DESC LIMIT 25', userId).map(this.presentLedger),
      audit: this.db.all('SELECT * FROM AuditLog WHERE target_user_id = ? ORDER BY created_at DESC LIMIT 25', userId).map(this.presentAudit),
      claims: this.db.all('SELECT * FROM Claims WHERE user_id = ? ORDER BY created_at DESC', userId).map((row) => this.presentClaim(row)),
    };
  }

  adminOverview() {
    const cycle = this.activeCycle();
    const members = this.db.all<UserRow>("SELECT * FROM Users WHERE role = 'MEMBER'").length;
    const totalSavingsCents = this.db
      .all<{ total: number }>("SELECT COALESCE(SUM(amount_paid_cents), 0) AS total FROM Contributions WHERE cycle_id = ? AND fund_type = 'SAVINGS'", cycle.id)
      .reduce((_, row) => row.total, 0);
    const totalInterestCents = sumCents(
      this.db.all<{ accrued_interest_cents: number }>('SELECT accrued_interest_cents FROM Debts WHERE cycle_id = ?', cycle.id).map((row) => row.accrued_interest_cents),
    );
    const totalDebtCents = this.db
      .all<{ total: number }>("SELECT COALESCE(SUM(current_balance_cents), 0) AS total FROM Debts WHERE status = 'ACTIVE' AND cycle_id = ?", cycle.id)
      .reduce((_, row) => row.total, 0);
    const openClaims = this.db.all<{ count: number }>("SELECT COUNT(*) AS count FROM Claims WHERE status IN ('OPEN','IN_REVIEW')").reduce((_, row) => row.count, 0);
    const month = new Date().getUTCMonth() + 1;
    const monthContributionsCents = this.db
      .all<{ total: number }>('SELECT COALESCE(SUM(amount_paid_cents), 0) AS total FROM Contributions WHERE cycle_id = ? AND month_number = ?', [cycle.id, month])
      .reduce((_, row) => row.total, 0);
    const totalSocialCents = this.db
      .all<{ total: number }>("SELECT COALESCE(SUM(amount_paid_cents), 0) AS total FROM Contributions WHERE cycle_id = ? AND fund_type = 'SOCIAL'", cycle.id)
      .reduce((_, row) => row.total, 0);
    const totalAssistanceCents = this.db
      .all<{ total: number }>('SELECT COALESCE(SUM(amount_cents), 0) AS total FROM Assistances WHERE cycle_id = ?', cycle.id)
      .reduce((_, row) => row.total, 0);
    const assistanceByType = {
      MARIAGE: this.db.all<{ total: number }>("SELECT COALESCE(SUM(amount_cents),0) AS total FROM Assistances WHERE cycle_id = ? AND type='MARIAGE'", cycle.id).reduce((_, r) => r.total, 0) / 100,
      MALADE: this.db.all<{ total: number }>("SELECT COALESCE(SUM(amount_cents),0) AS total FROM Assistances WHERE cycle_id = ? AND type='MALADE'", cycle.id).reduce((_, r) => r.total, 0) / 100,
      DECES: this.db.all<{ total: number }>("SELECT COALESCE(SUM(amount_cents),0) AS total FROM Assistances WHERE cycle_id = ? AND type='DECES'", cycle.id).reduce((_, r) => r.total, 0) / 100,
    };
    return {
      cycle: this.presentCycle(cycle),
      members,
      totalSavings: totalSavingsCents / 100,
      totalInterest: totalInterestCents / 100,
      totalDebt: totalDebtCents / 100,
      openClaims,
      monthContributions: monthContributionsCents / 100,
      totalSocial: totalSocialCents / 100,
      totalAssistance: totalAssistanceCents / 100,
      assistanceByType,
    };
  }

  membersOverview() {
    const cycle = this.activeCycle();
    return this.db.all<UserRow>("SELECT * FROM Users WHERE role = 'MEMBER' ORDER BY member_code ASC").map((member) => {
      const savings = this.savingsFor(member.id, cycle.id);
      const debt = this.db
        .all<{ total: number }>("SELECT COALESCE(SUM(current_balance_cents), 0) AS total FROM Debts WHERE user_id = ? AND cycle_id = ? AND status = 'ACTIVE'", [member.id, cycle.id])
        .reduce((_, row) => row.total, 0);
      return {
        id: member.id,
        memberCode: member.member_code,
        fullName: member.full_name,
        sex: member.sex ?? null,
        phoneNumber: member.phone_number,
        monthlyCommitment: member.monthly_commitment_cents / 100,
        socialFund: member.social_fund_cents / 100,
        isActive: !!member.is_active,
        createdAt: member.created_at,
        savings: savings.capitalCents / 100,
        paidMonths: savings.paidMonths,
        debt: debt / 100,
      };
    });
  }

  // ------------------------------------------------------------- helpers

  findUser(id: string): UserRow {
    const user = this.db.one<UserRow>('SELECT * FROM Users WHERE id = ?', id);
    if (!user) throw new NotFoundException('Membre introuvable.');
    return user;
  }

  addLedger(entry: {
    userId: string;
    cycleId?: string | null;
    debtId?: string | null;
    type: string;
    amountCents: number;
    balanceAfterCents: number;
    description: string;
    recordedBy?: string | null;
  }): void {
    this.db.run(
      `INSERT INTO TransactionsLedger (id, user_id, cycle_id, debt_id, type, amount_cents, balance_after_cents, description, recorded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid(), entry.userId, entry.cycleId || null, entry.debtId || null, entry.type, entry.amountCents, entry.balanceAfterCents, entry.description, entry.recordedBy || null, isoNow()],
    );
  }

  addAudit(actorId: string | null, action: string, targetUserId: string | null, details: object): void {
    this.db.run('INSERT INTO AuditLog (id, actor_id, action, target_user_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      uid(),
      actorId,
      action,
      targetUserId,
      JSON.stringify(details),
      isoNow(),
    ]);
  }

  addNotification(userId: string, cycleId: string | null, type: string, title: string, message: string, dueDate: string | null): void {
    this.db.run(
      'INSERT INTO Notifications (id, user_id, cycle_id, type, title, message, due_date, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)',
      [uid(), userId, cycleId, type, title, message, dueDate, isoNow()],
    );
  }

  presentNotification = (row: any) => ({
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    dueDate: row.due_date,
    isRead: !!row.is_read,
    createdAt: row.created_at,
  });

  presentLedger = (row: any) => ({
    id: row.id,
    type: row.type,
    amount: row.amount_cents / 100,
    balanceAfter: row.balance_after_cents / 100,
    description: row.description,
    createdAt: row.created_at,
    recordedBy: row.recorded_by,
  });

  presentAudit = (row: any) => ({
    id: row.id,
    actorId: row.actor_id,
    action: row.action,
    targetUserId: row.target_user_id,
    details: JSON.parse(row.details || '{}'),
    createdAt: row.created_at,
  });

  presentClaim(row: any) {
    return {
      id: row.id,
      category: row.category,
      description: row.description,
      proofImageUrl: row.proof_image_url,
      status: row.status,
      adminResponse: row.admin_response,
      createdAt: row.created_at,
      resolvedAt: row.resolved_at,
      memberName: row.full_name || undefined,
      memberCode: row.member_code || undefined,
    };
  }
}
