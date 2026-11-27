import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { DatabaseSync } from 'node:sqlite';
import * as fs from 'node:fs';
import * as path from 'node:path';

/** Repository SQLite transactionnel. Les montants sont stockés en centimes (INTEGER). */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly db: DatabaseSync;
  readonly dbPath: string;

  constructor() {
    const dataDir = path.resolve(process.cwd(), process.env.ECOFORCE_DB_DIR || './data');
    fs.mkdirSync(dataDir, { recursive: true });
    this.dbPath = path.join(dataDir, process.env.ECOFORCE_DB_NAME || 'ecoforce.db');
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    this.migrate();
  }

  onModuleDestroy(): void {
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS FiscalCycles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        interest_rate_bps INTEGER NOT NULL DEFAULT 1000,
        status TEXT NOT NULL CHECK (status IN ('ACTIVE','CLOSED')),
        closed_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS Users (
        id TEXT PRIMARY KEY,
        member_code TEXT NOT NULL UNIQUE,
        full_name TEXT NOT NULL,
        sex TEXT,
        phone_number TEXT NOT NULL UNIQUE,
        email_address TEXT,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('MEMBER','SUPER_ADMIN')),
        monthly_commitment_cents INTEGER NOT NULL DEFAULT 0,
        social_fund_cents INTEGER NOT NULL DEFAULT 0,
        must_change_password INTEGER NOT NULL DEFAULT 0,
        token_version INTEGER NOT NULL DEFAULT 0,
        is_active INTEGER NOT NULL DEFAULT 1,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        last_admin_seen_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS Contributions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        cycle_id TEXT NOT NULL REFERENCES FiscalCycles(id) ON DELETE CASCADE,
        month_number INTEGER NOT NULL CHECK (month_number BETWEEN 1 AND 12),
        amount_paid_cents INTEGER NOT NULL CHECK (amount_paid_cents > 0),
        fund_type TEXT NOT NULL DEFAULT 'SAVINGS' CHECK (fund_type IN ('SAVINGS','SOCIAL')),
        payment_date TEXT NOT NULL,
        recorded_by TEXT REFERENCES Users(id),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_contributions_user_cycle ON Contributions(user_id, cycle_id);

      CREATE TABLE IF NOT EXISTS Debts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        cycle_id TEXT NOT NULL REFERENCES FiscalCycles(id) ON DELETE CASCADE,
        initial_principal_cents INTEGER NOT NULL,
        current_balance_cents INTEGER NOT NULL,
        accrued_interest_cents INTEGER NOT NULL DEFAULT 0,
        last_compounded_at TEXT,
        last_compounded_period TEXT,
        status TEXT NOT NULL CHECK (status IN ('ACTIVE','PAID_OFF','DEDUCTED_AT_CLOSING')),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_debts_user_cycle ON Debts(user_id, cycle_id);

      CREATE TABLE IF NOT EXISTS TransactionsLedger (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        cycle_id TEXT REFERENCES FiscalCycles(id) ON DELETE SET NULL,
        debt_id TEXT REFERENCES Debts(id) ON DELETE SET NULL,
        type TEXT NOT NULL CHECK (type IN ('CONTRIBUTION','DEBT_ISSUED','DEBT_REPAYMENT','INTEREST_APPLIED','FINAL_PAYOUT','SOCIAL_FUND','ASSISTANCE')),
        amount_cents INTEGER NOT NULL,
        balance_after_cents INTEGER NOT NULL DEFAULT 0,
        description TEXT NOT NULL,
        recorded_by TEXT REFERENCES Users(id),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ledger_user ON TransactionsLedger(user_id, created_at);

      CREATE TABLE IF NOT EXISTS Claims (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        cycle_id TEXT REFERENCES FiscalCycles(id) ON DELETE SET NULL,
        category TEXT NOT NULL CHECK (category IN ('MISSING_CONTRIBUTION','DEBT_CALCULATION','OTHER')),
        description TEXT NOT NULL,
        proof_image_url TEXT,
        status TEXT NOT NULL CHECK (status IN ('OPEN','IN_REVIEW','RESOLVED','REJECTED')),
        admin_response TEXT,
        resolved_by TEXT REFERENCES Users(id),
        resolved_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_claims_status ON Claims(status, created_at);

      CREATE TABLE IF NOT EXISTS Payouts (
        id TEXT PRIMARY KEY,
        cycle_id TEXT NOT NULL REFERENCES FiscalCycles(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        capital_cents INTEGER NOT NULL,
        dividend_cents INTEGER NOT NULL,
        debt_deducted_cents INTEGER NOT NULL,
        net_cents INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (cycle_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS Notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        cycle_id TEXT REFERENCES FiscalCycles(id) ON DELETE SET NULL,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        due_date TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS AuditLog (
        id TEXT PRIMARY KEY,
        actor_id TEXT REFERENCES Users(id),
        action TEXT NOT NULL,
        target_user_id TEXT REFERENCES Users(id),
        details TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_target ON AuditLog(target_user_id, created_at);

      CREATE TABLE IF NOT EXISTS AuthAttempts (
        key TEXT PRIMARY KEY,
        failures INTEGER NOT NULL DEFAULT 0,
        locked_until TEXT,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS Settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS EmailsOutbox (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        recipient_phone TEXT NOT NULL,
        recipient_email TEXT,
        subject TEXT NOT NULL,
        body TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SENT','FAILED')),
        sent_at TEXT,
        error TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_outbox_status ON EmailsOutbox(status, created_at);

      CREATE TABLE IF NOT EXISTS PendingContributions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        cycle_id TEXT NOT NULL REFERENCES FiscalCycles(id) ON DELETE CASCADE,
        month_number INTEGER NOT NULL CHECK (month_number BETWEEN 1 AND 12),
        amount_paid_cents INTEGER NOT NULL CHECK (amount_paid_cents > 0),
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','REFUSED')),
        created_by TEXT REFERENCES Users(id),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pending_user ON PendingContributions(user_id, status);

      CREATE TABLE IF NOT EXISTS Assistances (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
        cycle_id TEXT NOT NULL REFERENCES FiscalCycles(id) ON DELETE CASCADE,
        type TEXT NOT NULL CHECK (type IN ('MARIAGE','MALADE','DECES')),
        amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
        note TEXT,
        recorded_by TEXT REFERENCES Users(id),
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_assistances_cycle ON Assistances(cycle_id, created_at);
    `);

    // Migrations douces pour les bases existantes.
    const userColumns = this.db.prepare('PRAGMA table_info(Users)').all() as Array<{ name: string }>;
    if (!userColumns.some((column) => column.name === 'sex')) {
      this.db.exec('ALTER TABLE Users ADD COLUMN sex TEXT');
    }

    const ledgerSql = this.one<{ sql: string }>("SELECT sql FROM sqlite_master WHERE type='table' AND name='TransactionsLedger'")?.sql || '';
    if (ledgerSql && !ledgerSql.includes("'ASSISTANCE'")) {
      this.db.exec(`
        PRAGMA foreign_keys = OFF;
        CREATE TABLE IF NOT EXISTS TransactionsLedger_new (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES Users(id) ON DELETE CASCADE,
          cycle_id TEXT REFERENCES FiscalCycles(id) ON DELETE SET NULL,
          debt_id TEXT REFERENCES Debts(id) ON DELETE SET NULL,
          type TEXT NOT NULL CHECK (type IN ('CONTRIBUTION','DEBT_ISSUED','DEBT_REPAYMENT','INTEREST_APPLIED','FINAL_PAYOUT','SOCIAL_FUND','ASSISTANCE')),
          amount_cents INTEGER NOT NULL,
          balance_after_cents INTEGER NOT NULL DEFAULT 0,
          description TEXT NOT NULL,
          recorded_by TEXT REFERENCES Users(id),
          created_at TEXT NOT NULL
        );
        INSERT INTO TransactionsLedger_new SELECT id, user_id, cycle_id, debt_id, type, amount_cents, balance_after_cents, description, recorded_by, created_at FROM TransactionsLedger;
        DROP TABLE TransactionsLedger;
        ALTER TABLE TransactionsLedger_new RENAME TO TransactionsLedger;
        CREATE INDEX IF NOT EXISTS idx_ledger_user ON TransactionsLedger(user_id, created_at);
        PRAGMA foreign_keys = ON;
      `);
    }
  }

  private normalize(params: any[]): any[] {
    return params.length === 1 && Array.isArray(params[0]) ? params[0] : params;
  }

  one<T = any>(sql: string, ...params: any[]): T | undefined {
    return this.db.prepare(sql).get(...this.normalize(params)) as T | undefined;
  }

  all<T = any>(sql: string, ...params: any[]): T[] {
    return this.db.prepare(sql).all(...this.normalize(params)) as T[];
  }

  run(sql: string, ...params: any[]): { changes: number } {
    const result = this.db.prepare(sql).run(...this.normalize(params));
    return { changes: Number(result.changes) };
  }

  private transactionDepth = 0;
  private savepointCounter = 0;

  /** Transactions imbriquées via SAVEPOINT (le seed appelle des services transactionnels). */
  transaction<T>(fn: () => T): T {
    if (this.transactionDepth > 0) {
      const savepoint = `sp_${++this.savepointCounter}`;
      this.db.exec(`SAVEPOINT ${savepoint}`);
      try {
        const result = fn();
        this.db.exec(`RELEASE SAVEPOINT ${savepoint}`);
        return result;
      } catch (error) {
        this.db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        this.db.exec(`RELEASE SAVEPOINT ${savepoint}`);
        throw error;
      }
    }
    this.db.exec('BEGIN IMMEDIATE');
    this.transactionDepth += 1;
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    } finally {
      this.transactionDepth -= 1;
    }
  }
}

export interface CycleRow {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  interest_rate_bps: number;
  status: 'ACTIVE' | 'CLOSED';
  closed_at: string | null;
  created_at: string;
}

export interface UserRow {
  id: string;
  member_code: string;
  full_name: string;
  sex: string | null;
  phone_number: string;
  email_address: string | null;
  password_hash: string;
  role: 'MEMBER' | 'SUPER_ADMIN';
  monthly_commitment_cents: number;
  social_fund_cents: number;
  must_change_password: number;
  token_version: number;
  is_active: number;
  failed_attempts: number;
  locked_until: string | null;
  last_admin_seen_at: string | null;
  created_at: string;
}

export interface DebtRow {
  id: string;
  user_id: string;
  cycle_id: string;
  initial_principal_cents: number;
  current_balance_cents: number;
  accrued_interest_cents: number;
  last_compounded_at: string | null;
  last_compounded_period: string | null;
  status: 'ACTIVE' | 'PAID_OFF' | 'DEDUCTED_AT_CLOSING';
  created_at: string;
}

export interface ContributionRow {
  id: string;
  user_id: string;
  cycle_id: string;
  month_number: number;
  amount_paid_cents: number;
  fund_type: 'SAVINGS' | 'SOCIAL';
  payment_date: string;
  recorded_by: string | null;
  created_at: string;
}

export interface PendingContributionRow {
  id: string;
  user_id: string;
  cycle_id: string;
  month_number: number;
  amount_paid_cents: number;
  status: 'PENDING' | 'ACCEPTED' | 'REFUSED';
  created_by: string | null;
  created_at: string;
}

export interface OutboxRow {
  id: string;
  kind: string;
  recipientPhone: string;
  recipientEmail: string | null;
  subject: string;
  body: string;
  status: 'PENDING' | 'SENT' | 'FAILED';
  sentAt: string | null;
  error: string | null;
  createdAt: string;
}

export interface ClaimRow {
  id: string;
  user_id: string;
  cycle_id: string | null;
  category: 'MISSING_CONTRIBUTION' | 'DEBT_CALCULATION' | 'OTHER';
  description: string;
  proof_image_url: string | null;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'REJECTED';
  admin_response: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

export const isoNow = (): string => new Date().toISOString();
export const uid = (): string => crypto.randomUUID();
