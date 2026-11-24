import { beforeEach, describe, expect, it } from 'vitest';
import * as os from 'node:os';
import * as path from 'node:path';
import { DatabaseService, isoNow, uid } from '../src/database/database.service';
import { FinanceService } from '../src/finance/finance.service';

let db: DatabaseService;
let finance: FinanceService;
let cycleId: string;
let adminId: string;
let alice: string;
let bob: string;

beforeEach(() => {
  process.env.ECOFORCE_DB_DIR = path.join(os.tmpdir(), `ecoforce-finance-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  process.env.ECOFORCE_DB_NAME = 'test.db';
  db = new DatabaseService();
  finance = new FinanceService(db);
  cycleId = uid();
  adminId = uid();
  alice = uid();
  bob = uid();
  db.run(
    `INSERT INTO FiscalCycles (id, name, start_date, end_date, interest_rate_bps, status, created_at)
     VALUES (?, 'Exercice test', '2026-01-01', '2027-01-01', 1000, 'ACTIVE', ?)`,
    [cycleId, isoNow()],
  );
  for (const [id, name, phone, code] of [
    [adminId, 'Admin', '+100000000000', 'ADM-000'],
    [alice, 'Alice', '+100000000001', 'ECO-001'],
    [bob, 'Bob', '+100000000002', 'ECO-002'],
  ]) {
    db.run(
      `INSERT INTO Users (id, member_code, full_name, phone_number, password_hash, role, monthly_commitment_cents, created_at)
       VALUES (?, ?, ?, ?, 'hash', ?, 10000, ?)`,
      [id, code, name, phone, id === adminId ? 'SUPER_ADMIN' : 'MEMBER', isoNow()],
    );
  }
});

describe('Moteur financier ECOFORCE', () => {
  it('applique des intérêts composés de 10 % mois après mois', () => {
    const debt = finance.issueDebt(alice, 10000, adminId, cycleId); // 100,00 €
    expect(debt.balance).toBe(100);
    finance.applyMonthlyInterest(cycleId, '2026-01');
    expect(finance.findDebt(debt.id).current_balance_cents).toBe(11000);
    finance.applyMonthlyInterest(cycleId, '2026-02');
    expect(finance.findDebt(debt.id).current_balance_cents).toBe(12100);
    finance.applyMonthlyInterest(cycleId, '2026-03');
    expect(finance.findDebt(debt.id).current_balance_cents).toBe(13310);
    expect(finance.findDebt(debt.id).accrued_interest_cents).toBe(3310);
  });

  it('est idempotent pour un même mois', () => {
    const debt = finance.issueDebt(bob, 10000, adminId, cycleId);
    finance.applyMonthlyInterest(cycleId, '2026-05');
    finance.applyMonthlyInterest(cycleId, '2026-05');
    expect(finance.findDebt(debt.id).current_balance_cents).toBe(11000);
  });

  it('déduit d’abord un remboursement partiel puis applique 10 % sur le reste', () => {
    const debt = finance.issueDebt(alice, 10000, adminId, cycleId);
    finance.applyMonthlyInterest(cycleId, '2026-06'); // 110
    finance.repayDebt(debt.id, 5000, adminId); // -50 => 60
    expect(finance.findDebt(debt.id).current_balance_cents).toBe(6000);
    finance.applyMonthlyInterest(cycleId, '2026-07'); // 66
    expect(finance.findDebt(debt.id).current_balance_cents).toBe(6600);
    finance.repayDebt(debt.id, 6600, adminId);
    expect(finance.findDebt(debt.id).status).toBe('PAID_OFF');
  });

  it('répartit les bénéfices au prorata et déduit les dettes à la clôture', () => {
    finance.recordContribution({ memberId: alice, monthNumber: 1, amount: 10000, adminId }); // 100 €
    finance.recordContribution({ memberId: bob, monthNumber: 1, amount: 10000, adminId });
    finance.recordContribution({ memberId: bob, monthNumber: 2, amount: 20000, adminId }); // Bob total 300 €
    // 40 € d’intérêts générés par la caisse, dette de 20 € restant pour Bob.
    const debtId = uid();
    db.run(
      `INSERT INTO Debts (id, user_id, cycle_id, initial_principal_cents, current_balance_cents, accrued_interest_cents, status, created_at)
       VALUES (?, ?, ?, 2000, 2000, 4000, 'ACTIVE', ?)`,
      [debtId, bob, cycleId, isoNow()],
    );
    const preview = finance.closePreview(cycleId);
    expect(preview.totals.totalInterest).toBe(40);
    expect(preview.totals.totalSavings).toBe(400);
    const aliceLine = preview.members.find((line) => line.userId === alice)!;
    const bobLine = preview.members.find((line) => line.userId === bob)!;
    expect(aliceLine.dividend).toBe(10);
    expect(bobLine.dividend).toBe(30);
    expect(bobLine.net).toBe(310); // 300 + 30 - 20
    const closed = finance.closeCycle(cycleId, adminId);
    expect(closed.nextCycle.status).toBe('ACTIVE');
    expect(db.one('SELECT status FROM FiscalCycles WHERE id = ?', cycleId)?.status).toBe('CLOSED');
    expect(finance.findDebt(debtId).status).toBe('DEDUCTED_AT_CLOSING');
  });
});
