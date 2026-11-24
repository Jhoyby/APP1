import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService, UserRow, isoNow, uid } from '../database/database.service';
import { hashPassword } from '../common/crypto';
import { toCents, formatCDF } from '../common/money';
import { FinanceService } from '../finance/finance.service';
import { MailService, MailVars } from '../mail/mail.service';
import { SettingsService } from '../settings/settings.service';
import { SeedService } from '../seed/seed.service';

function randomPin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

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
      for (const table of ['TransactionsLedger', 'Payouts', 'Notifications', 'Claims', 'PendingContributions', 'Contributions', 'Debts']) {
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

  createMember(input: { fullName: string; phone: string; monthlyCommitment: number; socialFund?: number; initialPin?: string }) {
    const fullName = input.fullName?.trim();
    const phone = input.phone?.trim();
    if (!fullName || fullName.length < 2) throw new BadRequestException('Le nom complet est obligatoire.');
    if (!/^\+?[0-9\s-]{8,20}$/.test(phone || '')) throw new BadRequestException('Numéro de téléphone invalide.');
    if (this.db.one('SELECT id FROM Users WHERE phone_number = ?', phone)) throw new BadRequestException('Ce numéro est déjà enregistré.');
    const monthly = toCents(input.monthlyCommitment);
    const social = toCents(input.socialFund || 0);
    if (monthly <= 0 || social < 0) throw new BadRequestException('La cotisation mensuelle doit être positive.');
    const lastCode = this.db
      .all<{ member_code: string }>("SELECT member_code FROM Users WHERE member_code LIKE 'ECO-%' ORDER BY member_code DESC LIMIT 1")
      .reduce((_, row) => row.member_code, 'ECO-000');
    const nextNumber = Number(lastCode.split('-')[1] || 0) + 1;
    const memberCode = `ECO-${String(nextNumber).padStart(3, '0')}`;
    const pin = input.initialPin || randomPin();
    if (!/^\d{6}$/.test(pin)) throw new BadRequestException('Le code PIN doit comporter 6 chiffres.');
    const id = uid();
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO Users (id, member_code, full_name, phone_number, password_hash, role, monthly_commitment_cents,
          social_fund_cents, must_change_password, token_version, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 'MEMBER', ?, ?, 1, 0, 1, ?)`,
        [id, memberCode, fullName, phone, hashPassword(pin), monthly, social, isoNow()],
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
    return { id, memberCode, fullName, phoneNumber: phone, monthlyCommitment: monthly / 100, initialPin: pin };
  }

  // ------------------------------------------------------------- paramètres

  getSettings() {
    const cycle = this.finance.activeCycle();
    return {
      interestRatePercent: cycle.interest_rate_bps / 100,
      maintenance404: this.settings.isMaintenance404(),
      cycleId: cycle.id,
      cycleName: cycle.name,
    };
  }

  updateSettings(dto: { interestRatePercent?: number; maintenance404?: boolean }) {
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
    phone?: string;
    monthlyCommitment?: number;
    socialFund?: number;
    isActive?: boolean;
    resetPin?: boolean;
  }, adminId: string) {
    const user = this.finance.findUser(input.memberId);
    if (user.role !== 'MEMBER') throw new BadRequestException('Action réservée aux comptes membres.');
    const next = {
      fullName: input.fullName?.trim() || user.full_name,
      phone: input.phone?.trim() || user.phone_number,
      monthly: input.monthlyCommitment === undefined ? user.monthly_commitment_cents : toCents(input.monthlyCommitment),
      social: input.socialFund === undefined ? user.social_fund_cents : toCents(input.socialFund),
      isActive: input.isActive === undefined ? user.is_active : input.isActive ? 1 : 0,
    };
    if (next.monthly <= 0 || next.social < 0) throw new BadRequestException('Montants invalides.');
    if (this.db.one('SELECT id FROM Users WHERE phone_number = ? AND id <> ?', [next.phone, user.id])) {
      throw new BadRequestException('Ce numéro est déjà utilisé par un autre membre.');
    }
    const pin = input.resetPin ? randomPin() : null;
    this.db.transaction(() => {
      this.db.run(
        `UPDATE Users SET full_name = ?, phone_number = ?, monthly_commitment_cents = ?, social_fund_cents = ?,
          is_active = ?, password_hash = ?, must_change_password = ?, token_version = token_version + 1 WHERE id = ?`,
        [
          next.fullName,
          next.phone,
          next.monthly,
          next.social,
          next.isActive,
          pin ? hashPassword(pin) : user.password_hash,
          pin ? 1 : user.must_change_password,
          user.id,
        ],
      );
      this.finance.addAudit(adminId, pin ? 'PIN_RESET' : 'MEMBER_UPDATED', user.id, {
        isActive: !!next.isActive,
        monthlyCommitment: next.monthly / 100,
      });
    });
    return { id: user.id, memberCode: user.member_code, initialPin: pin };
  }

  listUsers(): Array<{ id: string; memberCode: string; fullName: string; phoneNumber: string; role: string; isActive: boolean; createdAt: string }> {
    return this.db
      .all<UserRow>('SELECT * FROM Users ORDER BY role DESC, member_code ASC')
      .map((row) => ({
        id: row.id,
        memberCode: row.member_code,
        fullName: row.full_name,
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
