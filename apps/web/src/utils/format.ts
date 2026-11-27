const currency = new Intl.NumberFormat('fr-CD', { style: 'currency', currency: 'CDF' });
const dateFormatter = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
const dateTimeFormatter = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Formate un montant en euros (unités monétaires). */
export function formatCDF(value: number | null | undefined): string {
  return currency.format(Number.isFinite(value) ? Number(value) : 0);
}

/** Formate un montant stocké en centimes. */
export function formatCents(cents: number | null | undefined): string {
  return formatCDF((Number.isFinite(cents) ? Number(cents) : 0) / 100);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormatter.format(date);
}

export function formatPct(value: number | null | undefined): string {
  return `${Math.round(Math.max(0, Math.min(100, Number(value) || 0)))} %`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export const CLAIM_CATEGORY_LABELS: Record<string, string> = {
  MISSING_CONTRIBUTION: 'Cotisation non enregistrée',
  DEBT_CALCULATION: 'Calcul de dette contesté',
  OTHER: 'Autre',
};

export const CLAIM_STATUS_LABELS: Record<string, string> = {
  OPEN: 'Ouverte',
  IN_REVIEW: 'En cours d’examen',
  RESOLVED: 'Résolue',
  REJECTED: 'Rejetée',
};

export const LEDGER_TYPE_LABELS: Record<string, string> = {
  CONTRIBUTION: 'Cotisation',
  SOCIAL_FUND: 'Fonds social',
  DEBT_ISSUED: 'Prêt octroyé',
  DEBT_REPAYMENT: 'Remboursement',
  INTEREST_APPLIED: 'Intérêts composés',
  FINAL_PAYOUT: 'Part finale',
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  MEMBER_CREATED: 'Membre créé',
  MEMBER_UPDATED: 'Membre modifié',
  PIN_RESET: 'Mot de passe réinitialisé',
  PASSWORD_RESET: 'Mot de passe réinitialisé',
  CONTRIBUTION_RECORDED: 'Cotisation enregistrée',
  DEBT_ISSUED: 'Prêt octroyé',
  DEBT_REPAYMENT: 'Remboursement enregistré',
  INTEREST_APPLIED: 'Intérêts appliqués',
  CLAIM_OPENED: 'Réclamation ouverte',
  CLAIM_PROCESSED: 'Réclamation traitée',
  CYCLE_CLOSED: 'Exercice clôturé',
};

export function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  switch (status) {
    case 'RESOLVED':
    case 'PAID_OFF':
    case 'ACTIVE':
      return 'success';
    case 'OPEN':
    case 'IN_REVIEW':
      return 'warning';
    case 'REJECTED':
    case 'DEDUCTED_AT_CLOSING':
      return 'danger';
    case 'CLOSED':
      return 'info';
    default:
      return 'neutral';
  }
}
