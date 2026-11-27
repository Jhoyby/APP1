import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService, UserRow, isoNow, uid } from '../database/database.service';
import { hashPassword, randomPassword } from '../common/crypto';
import { toCents, formatCDF } from '../common/money';
import { FinanceService } from '../finance/finance.service';
import { MailService, MailVars } from '../mail/mail.service';
import { SettingsService } from '../settings/settings.service';
import { SeedService } from '../seed/seed.service';



@Injectable()
export class AdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly finance: FinanceService,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
    private readonly seed: SeedService,
  ) {}

  // ------------------------------------------------------------- membres

  /** Supprime un membre : ses cotisations, dettes, réclamations, réclamations en attente, mails et trace d'audit. */
  deleteMember(memberId: string) {
    const user = this.finance.findUser(memberId);
    if (user.role !== 'MEMBER') throw new BadRequestException('Action réservée aux comptes membres.');
    this.db.transaction(() => {
      for (const table of ['TransactionsLedger', 'Payouts', 'Notifications', 'Claims', 'PendingContributions', 'Contributions', 'Debts', 'Assistances']) {
        this.db.run(`DELETE FROM ${table} WHERE user_id = ?`, [memberId]);
      }
      this.db.run('DELETE FROM AuditLog WHERE actor_id = ? OR target_user_id = ?', [memberId, memberId]);
      this.db.run('DELETE FROM EmailsOutbox WHERE recipient_phone = ?', [user.phone_number]);
      this.db.run('DELETE FROM Users WHERE id = ?', [memberId]);
    });
    this.finance.addAudit(null, 'MEMBER_DELETED', null, { memberCode: user.member_code, fullName: user.full_name });
    return { id: user.id, memberCode: user.member_code, fullName: user.full_name };
  }

  /** CSV d’export des membres (code, nom, téléphone, engagement, épargne, dette, mois payés, statut). */
  membersCsv(): string {
    const members = this.finance.membersOverview();
    const header = ['Code', 'Nom', 'Téléphone', 'Cotisation (FC)', 'Épargne (FC)', 'Dette (FC)', 'Mois payés', 'Statut'];
    const rows = members.map((m) =>
      [m.memberCode, m.fullName, m.phoneNumber, formatCDF(m.monthlyCommitment), formatCDF(m.savings), formatCDF(m.debt), String(m.paidMonths), m.isActive ? 'Actif' : 'Suspendu']
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(';'),
    );
    return ['\uFEFF' + header.map((h) => `"${h}"`).join(';'), ...rows].join('\r\n');
  }

  /**
   * Vide la base de données (cycle, membres, cotisations, dettes, réclamations,
   * notifications, audit, outbox, paramètres).
   * Avec `reseedDemo` : recrée le cycle actif + les données de démonstration.
   */
  resetDatabase(input: { reseedDemo?: boolean } = {}) {
    this.db.transaction(() => {
      for (const table of [
        'EmailsOutbox',
        'PendingContributions',
        'Assistances',
        'Claims',
        'Notifications',
        'AuditLog',
        'TransactionsLedger',
        'Payouts',
        'Contributions',
        'Debts',
        'FiscalCycles',
        'Users',
        'AuthAttempts',
        'Settings',
      ]) {
        this.db.run(`DELETE FROM ${table}`);
      }
    });
    if (input.reseedDemo) {
      this.seed.seedIfEmpty();
    }
    return { reseedDemo: !!input.reseedDemo, members: 0 };
  }

  /** Définit le début et la fin de l'exercice actif. */
  setCyclePeriod(dto: { startDate: string; endDate: string }) {
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new BadRequestException('Dates invalides.');
    }
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('La fin de l’exercice doit être postérieure à son début.');
    }
    const cycle = this.finance.activeCycle();
    this.db.run('UPDATE FiscalCycles SET start_date = ?, end_date = ? WHERE id = ?', [dto.startDate, dto.endDate, cycle.id]);
    return this.finance.presentCycle(cycle);
  }

  createMember(input: { fullName: string; phone: string; sex?: 'M' | 'F'; monthlyCommitment: number; socialFund?: number; password?: string; initialPassword?: string; initialPin?: string; requirePinChange?: boolean }) {
    const fullName = input.fullName?.trim();
    const phone = input.phone?.trim();
    const sex = input.sex === 'M' || input.sex === 'F' ? input.sex : null;
    if (!fullName || fullName.length < 2) throw new BadRequestException('Le nom complet est obligatoire.');
    if (!/^\+?[0-9\s-]{8,20}$/.test(phone || '')) throw new BadRequestException('Numéro de téléphone invalide.');
    if (this.db.one('SELECT id FROM Users WHERE phone_number = ?', phone)) throw new BadRequestException('Ce numéro est déjà enregistré.');
    // Connexion par nom : le nom doit être unique (insensible à la casse).
    if (this.db.one("SELECT id FROM Users WHERE LOWER(TRIM(full_name)) = LOWER(?)", fullName)) throw new BadRequestException('Un membre porte déjà ce nom.');
    const monthly = toCents(input.monthlyCommitment);
    const social = toCents(input.socialFund || 0);
    if (monthly <= 0 || social < 0) throw new BadRequestException('La cotisation mensuelle doit être positive.');
    const lastCode = this.db
      .all<{ member_code: string }>("SELECT member_code FROM Users WHERE member_code LIKE 'ECO-%' ORDER BY member_code DESC LIMIT 1")
      .reduce((_, row) => row.member_code, 'ECO-000');
    const nextNumber = Number(lastCode.split('-')[1] || 0) + 1;
    const memberCode = `ECO-${String(nextNumber).padStart(3, '0')}`;
    // Mot de passe/PIN attribué par l'administrateur ; si vide, un mot de passe fort est généré.
    const assigned = (input.password ?? input.initialPassword ?? input.initialPin ?? '').trim();
    const passwordGenerated = assigned.length === 0;
    const password = passwordGenerated ? randomPassword() : assigned;
    if (password.length < 4) throw new BadRequestException('Le mot de passe doit comporter au moins 4 caractères.');
    const mustChange = input.requirePinChange === undefined ? false : !!input.requirePinChange;
    const id = uid();
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO Users (id, member_code, full_name, sex, phone_number, password_hash, role, monthly_commitment_cents,
          social_fund_cents, must_change_password, token_version, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'MEMBER', ?, ?, ?, 0, 1, ?)`,
        [id, memberCode, fullName, sex, phone, hashPassword(password), monthly, social, mustChange ? 1 : 0, isoNow()],
      );
      this.finance.addAudit(null, 'MEMBER_CREATED', id, { memberCode, monthlyCommitment: monthly / 100 });
      this.mail.enqueue({
        kind: 'WELCOME',
        recipientPhone: phone,
        recipientEmail: null,
        recipientName: fullName,
        vars: { name: fullName, amount: (monthly / 100).toString(), month: this.finance.cycleProgress(this.finance.activeCycle()).currentMonth },
      });
    });
    return {
      id,
      memberCode,
      fullName,
      sex,
      phoneNumber: phone,
      monthlyCommitment: monthly / 100,
      /** Mot de passe attribué au membre (à communiquer une seule fois). */
      initialPassword: password,
      initialPin: password,
      passwordGenerated,
      mustChangePassword: mustChange,
    };
  }

  // ------------------------------------------------------------- paramètres

  getSettings() {
    const cycle = this.finance.activeCycle();
    return {
      interestRatePercent: cycle.interest_rate_bps / 100,
      maintenance404: this.settings.isMaintenance404(),
      monthlySavings: Number(this.settings.get('monthly_savings_cents') || 0) / 100,
      monthlySocial: Number(this.settings.get('monthly_social_cents') || 0) / 100,
      cycleId: cycle.id,
      cycleName: cycle.name,
    };
  }

  updateSettings(dto: { interestRatePercent?: number; maintenance404?: boolean; monthlySavings?: number; monthlySocial?: number; applyMonthlyToAllMembers?: boolean }) {
    const cycle = this.finance.activeCycle();
    if (dto.interestRatePercent !== undefined) {
      const percent = Number(dto.interestRatePercent);
      if (!Number.isFinite(percent) || percent < 0 || percent > 50) {
        throw new BadRequestException('Le taux d’intérêt doit être compris entre 0 et 50 %.');
      }
      this.db.run('UPDATE FiscalCycles SET interest_rate_bps = ? WHERE id = ?', [Math.round(percent * 100), cycle.id]);
    }
    if (dto.maintenance404 !== undefined) {
      this.settings.setMaintenance404(dto.maintenance404);
    }
    const savings = dto.monthlySavings === undefined ? undefined : toCents(dto.monthlySavings);
    const social = dto.monthlySocial === undefined ? undefined : toCents(dto.monthlySocial);
    if (savings !== undefined && savings <= 0) {
      throw new BadRequestException('Le montant d’épargne mensuel doit être positif.');
    }
    if (social !== undefined && social < 0) {
      throw new BadRequestException('Le montant du fonds social ne peut pas être négatif.');
    }
    if (savings !== undefined) this.settings.set('monthly_savings_cents', String(savings));
    if (social !== undefined) this.settings.set('monthly_social_cents', String(social));
    if (dto.applyMonthlyToAllMembers && (savings !== undefined || social !== undefined)) {
      const currentSavings = savings ?? Number(this.settings.get('monthly_savings_cents') || 0);
      const currentSocial = social ?? Number(this.settings.get('monthly_social_cents') || 0);
      if (currentSavings <= 0) {
        throw new BadRequestException('Définissez d’abord un montant d’épargne mensuel positif.');
      }
      this.db.run(
        "UPDATE Users SET monthly_commitment_cents = ?, social_fund_cents = ? WHERE role = 'MEMBER'",
        [currentSavings, currentSocial],
      );
    }
    return this.getSettings();
  }

  // ------------------------------------------------------------- évolution

  /** Évolution des cotisations : totaux mensuels du cycle + séries par membre. */
  evolution() {
    const cycle = this.finance.activeCycle();
    const months = Array.from({ length: 12 }, (_, index) => index + 1);
    const totals = months.map((month) => ({
      month,
      label: `Mois ${month}`,
      total:
        this.db
          .all<{ c: number }>(
            "SELECT COALESCE(SUM(amount_paid_cents), 0) AS c FROM Contributions WHERE cycle_id = ? AND month_number = ? AND fund_type = 'SAVINGS'",
            [cycle.id, month],
          )
          .reduce((_, row) => row.c, 0) / 100,
    }));
    const series = this.db
      .all<UserRow>("SELECT * FROM Users WHERE role = 'MEMBER' ORDER BY member_code ASC")
      .map((member) => ({
        memberCode: member.member_code,
        fullName: member.full_name,
        monthly: months.map(
          (month) =>
            this.db
              .all<{ c: number }>(
                'SELECT COALESCE(SUM(amount_paid_cents), 0) AS c FROM Contributions WHERE cycle_id = ? AND user_id = ? AND month_number = ?',
                [cycle.id, member.id, month],
              )
              .reduce((_, row) => row.c, 0) / 100,
        ),
      }));
    return { cycle: this.finance.presentCycle(cycle), months: totals, series };
  }

  updateMember(input: {
    memberId: string;
    fullName?: string;
    sex?: 'M' | 'F';
    phone?: string;
    monthlyCommitment?: number;
    socialFund?: number;
    isActive?: boolean;
    resetPassword?: boolean;
    newPassword?: string;
    resetPin?: boolean;
  }, adminId: string) {
    const user = this.finance.findUser(input.memberId);
    if (user.role !== 'MEMBER') throw new BadRequestException('Action réservée aux comptes membres.');
    const next = {
      fullName: input.fullName?.trim() || user.full_name,
      sex: input.sex === 'M' || input.sex === 'F' ? input.sex : user.sex,
      phone: input.phone?.trim() || user.phone_number,
      monthly: input.monthlyCommitment === undefined ? user.monthly_commitment_cents : toCents(input.monthlyCommitment),
      social: input.socialFund === undefined ? user.social_fund_cents : toCents(input.socialFund),
      isActive: input.isActive === undefined ? user.is_active : input.isActive ? 1 : 0,
    };
    if (next.monthly <= 0 || next.social < 0) throw new BadRequestException('Montants invalides.');
    if (this.db.one('SELECT id FROM Users WHERE phone_number = ? AND id <> ?', [next.phone, user.id])) {
      throw new BadRequestException('Ce numéro est déjà utilisé par un autre membre.');
    }
    // Connexion par nom : empêcher les doublons (insensible à la casse).
    if (this.db.one("SELECT id FROM Users WHERE LOWER(TRIM(full_name)) = LOWER(?) AND id <> ?", [next.fullName, user.id])) {
      throw new BadRequestException('Un autre membre porte déjà ce nom.');
    }
    // Réattribution du mot de passe par l'administrateur.
    const resetRequested = input.resetPassword ?? input.resetPin ?? false;
    let newPassword: string | null = null;
    if (input.newPassword && input.newPassword.trim()) {
      newPassword = input.newPassword.trim();
      if (newPassword.length < 4) throw new BadRequestException('Le mot de passe doit comporter au moins 4 caractères.');
    } else if (resetRequested) {
      newPassword = randomPassword();
    }
    this.db.transaction(() => {
      this.db.run(
        `UPDATE Users SET full_name = ?, sex = ?, phone_number = ?, monthly_commitment_cents = ?, social_fund_cents = ?,
          is_active = ?, password_hash = ?, must_change_password = ?, token_version = token_version + 1 WHERE id = ?`,
        [
          next.fullName,
          next.sex,
          next.phone,
          next.monthly,
          next.social,
          next.isActive,
          newPassword ? hashPassword(newPassword) : user.password_hash,
          newPassword ? 0 : user.must_change_password,
          user.id,
        ],
      );
      this.finance.addAudit(adminId, newPassword ? 'PASSWORD_RESET' : 'MEMBER_UPDATED', user.id, {
        isActive: !!next.isActive,
        monthlyCommitment: next.monthly / 100,
      });
    });
    return { id: user.id, memberCode: user.member_code, initialPassword: newPassword, initialPin: newPassword, passwordReset: !!newPassword };
  }

  listUsers(): Array<{ id: string; memberCode: string; fullName: string; sex: string | null; phoneNumber: string; role: string; isActive: boolean; createdAt: string }> {
    return this.db
      .all<UserRow>('SELECT * FROM Users ORDER BY role DESC, member_code ASC')
      .map((row) => ({
        id: row.id,
        memberCode: row.member_code,
        fullName: row.full_name,
        sex: row.sex ?? null,
        phoneNumber: row.phone_number,
        role: row.role,
        isActive: !!row.is_active,
        createdAt: row.created_at,
      }));
  }

  ledger(limit = 100) {
    return this.db
      .all('SELECT l.*, u.full_name, u.member_code FROM TransactionsLedger l JOIN Users u ON u.id = l.user_id ORDER BY l.created_at DESC LIMIT ?', limit)
      .map((row: any) => ({ ...this.finance.presentLedger(row), memberName: row.full_name, memberCode: row.member_code, type: row.type }));
  }

  audit(limit = 100) {
    return this.db
      .all(
        `SELECT a.*, actor.full_name AS actor_name, target.full_name AS target_name, target.member_code AS target_code
         FROM AuditLog a LEFT JOIN Users actor ON actor.id = a.actor_id LEFT JOIN Users target ON target.id = a.target_user_id
         ORDER BY a.created_at DESC LIMIT ?`,
        limit,
      )
      .map((row: any) => ({ ...this.finance.presentAudit(row), actorName: row.actor_name || 'Système', targetName: row.target_name, targetCode: row.target_code }));
  }

  debts() {
    const cycle = this.finance.activeCycle();
    return this.db
      .all(
        `SELECT d.*, u.full_name, u.member_code FROM Debts d JOIN Users u ON u.id = d.user_id
         WHERE d.cycle_id = ? ORDER BY d.created_at DESC`,
        cycle.id,
      )
      .map((row: any) => ({ ...this.finance.presentDebt(row, cycle.interest_rate_bps), memberName: row.full_name, memberCode: row.member_code, userId: row.user_id }));
  }

  payouts(cycleId?: string) {
    const cycle = this.finance.cycle(cycleId);
    return this.db
      .all(
        `SELECT p.*, u.full_name, u.member_code FROM Payouts p JOIN Users u ON u.id = p.user_id
         WHERE p.cycle_id = ? ORDER BY u.member_code ASC`,
        cycle.id,
      )
      .map((row: any) => ({
        id: row.id,
        memberCode: row.member_code,
        fullName: row.full_name,
        capital: row.capital_cents / 100,
        dividend: row.dividend_cents / 100,
        debtDeducted: row.debt_deducted_cents / 100,
        net: row.net_cents / 100,
      }));
  }

  /** Remet à zéro cotisations et dettes de tous les membres pour l'exercice actif (les membres sont conservés). */
  resetMemberFinancials(adminId?: string) {
    const cycle = this.finance.activeCycle();
    const result = this.db.transaction(() => {
      const contributions = this.db.one<{ count: number }>('SELECT COUNT(*) AS count FROM Contributions WHERE cycle_id = ?', cycle.id)?.count || 0;
      const debts = this.db.one<{ count: number }>('SELECT COUNT(*) AS count FROM Debts WHERE cycle_id = ?', cycle.id)?.count || 0;
      const pending = this.db.one<{ count: number }>('SELECT COUNT(*) AS count FROM PendingContributions WHERE cycle_id = ?', cycle.id)?.count || 0;
      this.db.run('DELETE FROM TransactionsLedger WHERE cycle_id = ?', cycle.id);
      this.db.run('DELETE FROM Payouts WHERE cycle_id = ?', cycle.id);
      this.db.run('DELETE FROM Contributions WHERE cycle_id = ?', cycle.id);
      this.db.run('DELETE FROM Debts WHERE cycle_id = ?', cycle.id);
      this.db.run('DELETE FROM Assistances WHERE cycle_id = ?', cycle.id);
      this.db.run('DELETE FROM PendingContributions WHERE cycle_id = ?', cycle.id);
      this.db.run('DELETE FROM Notifications WHERE cycle_id = ? AND type IN (?, ?, ?, ?)', [cycle.id, 'CONTRIBUTION', 'DEBT', 'INTEREST', 'PAYOUT']);
      return { contributions, debts, pending };
    });
    this.finance.addAudit(adminId || null, 'FINANCIALS_RESET', null, { cycleId: cycle.id, ...result });
    return { cycleId: cycle.id, cycleName: cycle.name, ...result };
  }

  /** Import en masse (ex. depuis Excel) : crée les membres manquants, mot de passe 1234 par défaut. */
  importMembers(input: { members: Array<{ fullName: string; sex?: 'M' | 'F'; phone?: string; initialPin?: string }> }, adminId?: string) {
    const rows = Array.isArray(input.members) ? input.members : [];
    if (rows.length === 0) throw new BadRequestException('Aucun membre à importer.');
    const settings = this.getSettings();
    const monthlyCommitment = settings.monthlySavings > 0 ? settings.monthlySavings : 100;
    const socialFund = settings.monthlySocial >= 0 ? settings.monthlySocial : 0;

    let created = 0;
    let skipped = 0;
    const errors: Array<{ row: number; fullName: string; reason: string }> = [];
    const createdMembers: Array<{ memberCode: string; fullName: string; phoneNumber: string; sex: string | null }> = [];

    // Précharge les téléphones existants pour générer des placeholders uniques.
    const usedPhones = new Set(this.db.all<{ phone_number: string }>('SELECT phone_number FROM Users').map((r) => r.phone_number));
    let placeholderSeq = 1;
    const nextPlaceholder = () => {
      while (usedPhones.has(`+243000${String(placeholderSeq).padStart(6, '0')}`)) placeholderSeq += 1;
      const phone = `+243000${String(placeholderSeq).padStart(6, '0')}`;
      placeholderSeq += 1;
      return phone;
    };

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const fullName = String(row.fullName || '').trim().replace(/\s+/g, ' ');
      if (!fullName) { skipped += 1; continue; }
      const sex = row.sex === 'M' || row.sex === 'F' ? row.sex : null;
      let phone = String(row.phone || '').trim().replace(/\s+/g, '');
      if (!phone) phone = nextPlaceholder();
      if (!phone.startsWith('+')) phone = phone.length >= 9 ? `+243${phone.replace(/^0/, '')}` : `+243${phone}`;
      if (!/^\+?[0-9]{8,20}$/.test(phone)) { phone = nextPlaceholder(); }
      if (usedPhones.has(phone)) { phone = nextPlaceholder(); }
      if (this.db.one("SELECT id FROM Users WHERE LOWER(TRIM(full_name)) = LOWER(?)", fullName)) { skipped += 1; continue; }

      try {
        const member = this.createMember({
          fullName,
          sex: sex ?? undefined,
          phone,
          monthlyCommitment,
          socialFund,
          initialPin: row.initialPin || '1234',
          requirePinChange: false,
        });
        usedPhones.add(phone);
        created += 1;
        createdMembers.push({ memberCode: member.memberCode, fullName: member.fullName, phoneNumber: member.phoneNumber, sex: member.sex });
      } catch (err: any) {
        errors.push({ row: i + 1, fullName, reason: err?.message || 'Erreur inconnue' });
      }
    }

    this.finance.addAudit(adminId || null, 'MEMBERS_IMPORTED', null, { created, skipped, errors: errors.length });
    return { created, skipped, errors, members: createdMembers };
  }

  /** Enregistre une assistance sociale (Mariage, Malade, Décès) pour un membre. */
  createAssistance(input: { memberId: string; type: 'MARIAGE' | 'MALADE' | 'DECES'; amount: number; note?: string }, adminId?: string) {
    const user = this.finance.findUser(input.memberId);
    if (user.role !== 'MEMBER') throw new BadRequestException('Action réservée aux comptes membres.');
    const amountCents = toCents(input.amount);
    if (amountCents <= 0) throw new BadRequestException('Le montant doit être positif.');
    const type = input.type;
    if (!['MARIAGE', 'MALADE', 'DECES'].includes(type)) throw new BadRequestException('Type d’assistance invalide.');
    const cycle = this.finance.activeCycle();
    const id = uid();
    const note = (input.note || '').trim() || null;
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO Assistances (id, user_id, cycle_id, type, amount_cents, note, recorded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, user.id, cycle.id, type, amountCents, note, adminId || null, isoNow()],
      );
      this.finance.addLedger({
        userId: user.id,
        cycleId: cycle.id,
        type: 'ASSISTANCE',
        amountCents: -amountCents,
        balanceAfterCents: 0,
        description: `Assistance ${type === 'MARIAGE' ? 'Mariage' : type === 'MALADE' ? 'Malade' : 'Décès'} — ${formatCDF(amountCents / 100)}${note ? ` (${note})` : ''}`,
        recordedBy: adminId || null,
      });
      this.finance.addAudit(adminId || null, 'ASSISTANCE_GRANTED', user.id, { type, amount: amountCents / 100, note });
      this.addNotification(user.id, cycle.id, 'ASSISTANCE', 'Assistance accordée', `Une assistance ${type.toLowerCase()} de ${formatCDF(amountCents / 100)} a été enregistrée pour votre compte.`);
    });
    return { id, memberId: user.id, memberCode: user.member_code, fullName: user.full_name, type, amount: amountCents / 100, note, createdAt: isoNow() };
  }

  private addNotification(userId: string, cycleId: string, type: string, title: string, message: string) {
    this.db.run(
      `INSERT INTO Notifications (id, user_id, cycle_id, type, title, message, due_date, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [uid(), userId, cycleId, type, title, message, null, isoNow()],
    );
  }

  listAssistances() {
    const cycle = this.finance.activeCycle();
    const rows = this.db.all<any>(
      `SELECT a.*, u.full_name, u.member_code
       FROM Assistances a JOIN Users u ON u.id = a.user_id
       WHERE a.cycle_id = ? ORDER BY a.created_at DESC`,
      cycle.id,
    );
    const items = rows.map((row) => ({
      id: row.id,
      memberId: row.user_id,
      memberCode: row.member_code,
      fullName: row.full_name,
      type: row.type,
      amount: row.amount_cents / 100,
      note: row.note,
      createdAt: row.created_at,
    }));
    const total = items.reduce((s, i) => s + i.amount, 0);
    const byType = {
      MARIAGE: items.filter((i) => i.type === 'MARIAGE').reduce((s, i) => s + i.amount, 0),
      MALADE: items.filter((i) => i.type === 'MALADE').reduce((s, i) => s + i.amount, 0),
      DECES: items.filter((i) => i.type === 'DECES').reduce((s, i) => s + i.amount, 0),
    };
    return { cycle: this.finance.presentCycle(cycle), total, byType, items };
  }
  reportCsv(cycleId?: string): string {
    const report = this.finance.closePreview(cycleId);
    const header = 'Code;Membre;Mois payes;Capital;Dividende;Dette deduite;Net';
    const lines = report.members.map((row) =>
      [row.memberCode, row.fullName, row.paidMonths, row.capital.toFixed(2), row.dividend.toFixed(2), row.debtDeducted.toFixed(2), row.net.toFixed(2)]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(';'),
    );
    return ['\uFEFF' + header, ...lines].join('\r\n');
  }
}
