-- Schéma PostgreSQL équivalent (montants en centimes BIGINT, rigoureusement entiers).
-- Le code applicatif manipule exclusivement des centiers : DECIMAL(15,2) en base
-- peut être utilisé à la place en adaptant l'épaisseur DatabaseService.

CREATE TABLE fiscal_cycles (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  interest_rate_bps INTEGER NOT NULL DEFAULT 1000,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'CLOSED')),
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE users (
  id UUID PRIMARY KEY,
  member_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone_number TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('MEMBER', 'SUPER_ADMIN')),
  monthly_commitment_cents BIGINT NOT NULL DEFAULT 0,
  social_fund_cents BIGINT NOT NULL DEFAULT 0,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  token_version INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  last_admin_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE contributions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_id UUID NOT NULL REFERENCES fiscal_cycles(id) ON DELETE CASCADE,
  month_number INTEGER NOT NULL CHECK (month_number BETWEEN 1 AND 12),
  amount_paid_cents BIGINT NOT NULL CHECK (amount_paid_cents > 0),
  fund_type TEXT NOT NULL DEFAULT 'SAVINGS' CHECK (fund_type IN ('SAVINGS', 'SOCIAL')),
  payment_date TIMESTAMPTZ NOT NULL,
  recorded_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_contributions_user_cycle ON contributions(user_id, cycle_id);

CREATE TABLE debts (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_id UUID NOT NULL REFERENCES fiscal_cycles(id) ON DELETE CASCADE,
  initial_principal_cents BIGINT NOT NULL,
  current_balance_cents BIGINT NOT NULL,
  accrued_interest_cents BIGINT NOT NULL DEFAULT 0,
  last_compounded_at TIMESTAMPTZ,
  last_compounded_period TEXT,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'PAID_OFF', 'DEDUCTED_AT_CLOSING')),
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_debts_user_cycle ON debts(user_id, cycle_id);

CREATE TABLE transactions_ledger (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_id UUID REFERENCES fiscal_cycles(id) ON DELETE SET NULL,
  debt_id UUID REFERENCES debts(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  amount_cents BIGINT NOT NULL,
  balance_after_cents BIGINT NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  recorded_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_ledger_user ON transactions_ledger(user_id, created_at);

CREATE TABLE claims (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_id UUID REFERENCES fiscal_cycles(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('MISSING_CONTRIBUTION', 'DEBT_CALCULATION', 'OTHER')),
  description TEXT NOT NULL,
  proof_image_url TEXT,
  status TEXT NOT NULL CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED')),
  admin_response TEXT,
  resolved_by UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_claims_status ON claims(status, created_at);

CREATE TABLE payouts (
  id UUID PRIMARY KEY,
  cycle_id UUID NOT NULL REFERENCES fiscal_cycles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  capital_cents BIGINT NOT NULL,
  dividend_cents BIGINT NOT NULL,
  debt_deducted_cents BIGINT NOT NULL,
  net_cents BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (cycle_id, user_id)
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cycle_id UUID REFERENCES fiscal_cycles(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  due_date DATE,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE audit_log (
  id UUID PRIMARY KEY,
  actor_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  target_user_id UUID REFERENCES users(id),
  details JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_audit_target ON audit_log(target_user_id, created_at);

CREATE TABLE auth_attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL
);
