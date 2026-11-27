import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService, CycleRow, isoNow, uid } from '../database/database.service';
import { hashPassword } from '../common/crypto';
import { rateToBps, toCents } from '../common/money';
import { FinanceService } from '../finance/finance.service';

const monthsAgo = (date: Date, months: number): Date => {
  const result = new Date(date.getTime());
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() - months);
  return result;
};
const periodOf = (date: Date): string => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;

@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);

  constructor(private readonly db: DatabaseService, private readonly finance: FinanceService) {}

  seedIfEmpty(): void {
    const count = this.db.one<{ count: number }>('SELECT COUNT(*) AS count FROM Users')?.count || 0;
    if (count > 0) {
      this.ensureDefaults();
      return;
    }
    if (process.env.SEED_DEMO_DATA === 'false') {
      this.logger.warn('Base vide mais SEED_DEMO_DATA=false : créez l’administrateur manuellement.');
      return;
    }
    this.seed();
    this.logger.log('Données de démonstration créées (5 membres, cotisations, dettes, réclamations).');
  }

  /** Migrations douces : montants mensuels standards par défaut. */
  private ensureDefaults(): void {
    if (this.db.one("SELECT key FROM Settings WHERE key = 'monthly_savings_cents'") === undefined) {
      const sample = this.db.one<{ monthly_commitment_cents: number; social_fund_cents: number }>(
        "SELECT monthly_commitment_cents, social_fund_cents FROM Users WHERE role = 'MEMBER' ORDER BY member_code ASC LIMIT 1",
      );
      this.db.run('INSERT INTO Settings (key, value, updated_at) VALUES (?, ?, ?)', [
        'monthly_savings_cents',
        String(sample?.monthly_commitment_cents || toCents(100)),
        isoNow(),
      ]);
      this.db.run('INSERT INTO Settings (key, value, updated_at) VALUES (?, ?, ?)', [
        'monthly_social_cents',
        String(sample?.social_fund_cents || toCents(5)),
        isoNow(),
      ]);
    }
  }

  seed(): void {
    this.db.transaction(() => this.build());
  }

  private build(): void {
    const now = new Date();
    const start = monthsAgo(now, 7);
    const end = new Date(start.getTime());
    end.setUTCMonth(end.getUTCMonth() + 12);
    const cycle: CycleRow = {
      id: uid(),
      name: `Exercice ${start.getUTCFullYear()}-${end.getUTCFullYear()}`,
      start_date: start.toISOString(),
      end_date: end.toISOString(),
      interest_rate_bps: rateToBps(process.env.INTEREST_RATE_BPS ? Number(process.env.INTEREST_RATE_BPS) / 10000 : '0.10'),
      status: 'ACTIVE',
      closed_at: null,
      created_at: isoNow(),
    };
    this.db.run(
      `INSERT INTO FiscalCycles (id, name, start_date, end_date, interest_rate_bps, status, closed_at, created_at)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE', NULL, ?)`,
      [cycle.id, cycle.name, cycle.start_date, cycle.end_date, cycle.interest_rate_bps, cycle.created_at],
    );

    // Montants mensuels standards (préremplis à la création d'un membre).
    this.db.run('INSERT INTO Settings (key, value, updated_at) VALUES (?, ?, ?)', ['monthly_savings_cents', String(toCents(100)), isoNow()]);
    this.db.run('INSERT INTO Settings (key, value, updated_at) VALUES (?, ?, ?)', ['monthly_social_cents', String(toCents(5)), isoNow()]);

    const adminId = uid();
    this.db.run(
      `INSERT INTO Users (id, member_code, full_name, phone_number, password_hash, role, monthly_commitment_cents,
        social_fund_cents, must_change_password, token_version, is_active, created_at)
       VALUES (?, 'ADM-000', ?, ?, ?, 'SUPER_ADMIN', 0, 0, 0, 0, 1, ?)`,
      [
        adminId,
        'Administrateur ECOFORCE',
        '+243000000000',
        hashPassword(process.env.ADMIN_MASTER_PASSWORD || 'Admin@Ecoforce2026!'),
        isoNow(),
      ],
    );

    const members = [
      { name: 'Alice Mukendi', phone: '+243810000001', monthly: 100, social: 5 },
      { name: 'Bob Kalonji', phone: '+243810000002', monthly: 150, social: 5 },
      { name: 'Chantal Nsimba', phone: '+243810000003', monthly: 80, social: 3 },
      { name: 'David Kabeya', phone: '+243810000004', monthly: 200, social: 10 },
      { name: 'Esther Tshala', phone: '+243810000005', monthly: 120, social: 5 },
    ];
    const ids: string[] = [];
    members.forEach((member, index) => {
      const id = uid();
      ids.push(id);
      this.db.run(
        `INSERT INTO Users (id, member_code, full_name, phone_number, password_hash, role, monthly_commitment_cents,
          social_fund_cents, must_change_password, token_version, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 'MEMBER', ?, ?, 0, 0, 1, ?)`,
        [id, `ECO-${String(index + 1).padStart(3, '0')}`, member.name, member.phone, hashPassword('123456'), toCents(member.monthly), toCents(member.social), isoNow()],
      );
    });

    const currentMonth = now.getUTCMonth() - start.getUTCMonth() + (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + 1;
    ids.forEach((id, memberIndex) => {
      for (let month = 1; month <= currentMonth; month += 1) {
        // Quelques mois manquants pour rendre le suivi réaliste.
        if ((memberIndex === 2 && month === 4) || (memberIndex === 4 && month === 6)) continue;
        const paidDate = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + month - 1, 5, 10, 0, 0));
        this.finance.recordContribution({
          memberId: id,
          monthNumber: month,
          amount: toCents(members[memberIndex].monthly),
          fundType: 'SAVINGS',
          paymentDate: paidDate.toISOString(),
          adminId,
        });
        if (month % 3 === 1 && members[memberIndex].social > 0) {
          this.finance.recordContribution({
            memberId: id,
            monthNumber: month,
            amount: toCents(members[memberIndex].social),
            fundType: 'SOCIAL',
            paymentDate: paidDate.toISOString(),
            adminId,
          });
        }
      }
    });

    const debt = this.finance.issueDebt(ids[1], toCents(500), adminId, cycle.id);
    for (const offset of [4, 5, 6]) {
      const period = periodOf(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + offset, 1)));
      if (period <= periodOf(now)) this.finance.applyMonthlyInterest(cycle.id, period);
    }
    this.finance.issueDebt(ids[3], toCents(250), adminId, cycle.id);
    void debt;

    for (const [index, memberId] of ids.slice(0, 3).entries()) {
      const claimId = uid();
      this.db.run(
        `INSERT INTO Claims (id, user_id, cycle_id, category, description, proof_image_url, status, admin_response, resolved_by, resolved_at, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
        [
          claimId,
          memberId,
          cycle.id,
          index === 0 ? 'MISSING_CONTRIBUTION' : index === 1 ? 'DEBT_CALCULATION' : 'OTHER',
          index === 0
            ? 'J’ai versé ma cotisation du mois 3 en espèces mais elle n’apparaît pas encore dans mon solde.'
            : index === 1
              ? 'Je souhaite vérifier le calcul des intérêts composés appliqués à mon prêt ce mois-ci.'
              : 'Merci de confirmer le montant de ma cotisation au fonds social.',
          index === 2 ? 'RESOLVED' : 'OPEN',
          index === 2 ? 'Montant confirmé et enregistré dans votre épargne.' : null,
          index === 2 ? adminId : null,
          index === 2 ? isoNow() : null,
          isoNow(),
        ],
      );
    }

    this.finance.addNotification(ids[0], cycle.id, 'WELCOME', 'Bienvenue chez ECOFORCE', 'Votre espace membre est prêt. Suivez votre épargne en temps réel !', null);
    this.finance.addNotification(ids[1], cycle.id, 'REMINDER', 'Échéance approchante', 'Votre dette sera majorée de 10 % en fin de mois si elle n’est pas remboursée.', null);
    this.finance.addAudit(adminId, 'CYCLE_CREATED', null, { name: cycle.name, interestRateBps: cycle.interest_rate_bps });
  }
}
