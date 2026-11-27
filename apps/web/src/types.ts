/** Types TypeScript alignés sur le contrat API ECOFORCE v1 (docs/API.md). */

type OpenString = string & {};

export type CycleStatus = 'ACTIVE' | 'CLOSED' | OpenString;
export type FundType = 'SAVINGS' | 'SOCIAL' | OpenString;
export type DebtStatus = 'ACTIVE' | 'PAID_OFF' | 'DEDUCTED_AT_CLOSING' | OpenString;
export type ClaimStatus = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'REJECTED' | OpenString;
export type ClaimCategory = 'MISSING_CONTRIBUTION' | 'DEBT_CALCULATION' | 'OTHER' | OpenString;

export interface Cycle {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: CycleStatus;
  interestRateBps?: number;
  currentMonth?: number;
  daysRemaining?: number;
  progressPct?: number;
  closedAt?: string | null;
  createdAt?: string;
}

export interface MemberProfile {
  id: string;
  memberCode: string;
  fullName: string;
  phoneNumber?: string;
  role?: string;
  monthlyCommitment: number;
  socialFund?: number;
  mustChangePassword?: boolean;
}

export interface AdminProfile {
  id: string;
  fullName: string;
  role?: string;
}

export interface LoginMemberResponse {
  token: string;
  member: MemberProfile;
  requiresPasswordChange: boolean;
}

export interface LoginAdminResponse {
  token: string;
  admin: AdminProfile;
}

export interface ChangePasswordResponse {
  token: string;
}

export interface Contribution {
  id: string;
  month: number;
  amount: number;
  fundType: FundType;
  date: string;
}

/** Montants en centimes (savings.*Cents). */
export interface Savings {
  capitalCents: number;
  socialCents: number;
  paidMonths: number;
  monthsLeft: number;
  remainingCents: number;
  progressPct: number;
  contributions: Contribution[];
}

/** Montants en euros (number). `monthsCompounded` est une clé de période ou null. */
export interface Debt {
  id: string;
  initialPrincipal: number;
  balance: number;
  accruedInterest: number;
  nextMonthInterest: number;
  nextMonthAmount: number;
  status: DebtStatus;
  createdAt: string;
  lastCompoundedAt: string | null;
  monthsCompounded: string | null;
}

/** Montants en euros (number). */
export interface Estimation {
  capital: number;
  dividend: number;
  totalInterest: number;
  totalSavings: number;
  debt: number;
  net: number;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  dueDate: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
  recordedBy: string | null;
  memberName?: string;
  memberCode?: string;
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  targetUserId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  actorName?: string;
  targetName?: string;
  targetCode?: string;
}

export interface Claim {
  id: string;
  category: ClaimCategory;
  description: string;
  proofImageUrl: string | null;
  status: ClaimStatus;
  adminResponse: string | null;
  createdAt: string;
  resolvedAt: string | null;
  memberName?: string;
  memberCode?: string;
}

export interface MemberDashboard {
  member: MemberProfile;
  cycle: Cycle;
  savings: Savings;
  debts: Debt[];
  estimation: Estimation;
  notifications: NotificationItem[];
  ledger: LedgerEntry[];
  audit: AuditEntry[];
  claims: Claim[];
}

export interface MemberHistoryItem {
  cycleName: string;
  capital: number;
  dividend: number;
  debtDeducted: number;
  net: number;
}

export interface AdminOverview {
  cycle: Cycle;
  members: number;
  totalSavings: number;
  totalInterest: number;
  totalDebt: number;
  openClaims: number;
  monthContributions: number;
  totalSocial?: number;
  totalAssistance?: number;
  assistanceByType?: { MARIAGE: number; MALADE: number; DECES: number };
}

export interface AssistanceItem {
  id: string;
  memberId: string;
  memberCode: string;
  fullName: string;
  type: 'MARIAGE' | 'MALADE' | 'DECES';
  amount: number;
  note?: string | null;
  createdAt: string;
}

export interface AssistancesResponse {
  cycle: Cycle;
  total: number;
  byType: { MARIAGE: number; MALADE: number; DECES: number };
  items: AssistanceItem[];
}

export interface AdminMemberDetails {
  id: string;
  memberCode: string;
  fullName: string;
  sex?: string | null;
  phoneNumber: string;
  monthlyCommitment: number;
  socialFund: number;
  isActive: boolean;
  createdAt: string;
  savings: number;
  paidMonths: number;
  debt: number;
}

export interface AdminDebt extends Debt {
  memberName: string;
  memberCode: string;
  userId: string;
}

export interface ClosePreview {
  cycle: Pick<Cycle, 'id' | 'name' | 'startDate' | 'endDate' | 'status'>;
  totals: {
    members: number;
    totalSavings: number;
    totalInterest: number;
    totalDebt: number;
    totalPayout: number;
  };
  members: Array<{
    userId: string;
    memberCode: string;
    fullName: string;
    paidMonths: number;
    capital: number;
    dividend: number;
    debtDeducted: number;
    net: number;
  }>;
  generatedAt: string;
}

export interface CloseResult extends ClosePreview {
  nextCycle: Cycle;
}

export interface Payout {
  id: string;
  memberCode: string;
  fullName: string;
  capital: number;
  dividend: number;
  debtDeducted: number;
  net: number;
}

export interface CreateMemberPayload {
  fullName: string;
  sex?: 'M' | 'F';
  phone: string;
  monthlyCommitment: number;
  socialFund?: number;
  /** Mot de passe attribué au membre par l'administrateur. */
  password?: string;
  initialPin?: string;
}

export interface CreateMemberResponse {
  id: string;
  memberCode: string;
  fullName: string;
  phoneNumber: string;
  monthlyCommitment: number;
  /** Mot de passe attribué (à communiquer une seule fois). */
  initialPassword: string;
  mustChangePassword?: boolean;
}

export interface UpdateMemberPayload {
  fullName?: string;
  sex?: 'M' | 'F';
  phone?: string;
  monthlyCommitment?: number;
  socialFund?: number;
  isActive?: boolean;
  /** Réattribuer un nouveau mot de passe généré. */
  resetPassword?: boolean;
  /** Nouveau mot de passe attribué par l'administrateur. */
  newPassword?: string;
  resetPin?: boolean;
}

export interface UpdateMemberResponse {
  id: string;
  memberCode: string;
  initialPassword?: string | null;
  passwordReset?: boolean;
}

export interface ContributionPayload {
  memberId: string;
  monthNumber: number;
  amount: number;
  fundType?: FundType;
  paymentDate?: string;
  /** Si vrai, le membre doit valider la contribution avant qu'elle n'entre en épargne. */
  requireAcceptance?: boolean;
}

export interface DebtPayload {
  memberId: string;
  principal: number;
}

export interface RepayPayload {
  amount: number;
}

export interface RepayResponse {
  repaid: number;
  remaining: number;
  status: DebtStatus;
}

export interface ResolveClaimPayload {
  status: ClaimStatus;
  adminResponse?: string;
  regularization?: {
    month: number;
    amount: number;
    fundType?: FundType;
  };
}

export interface ResolveClaimResponse {
  claim: Claim;
  regularization: unknown;
}

export interface ApplyInterestResponse {
  applied: number;
  interestTotal: number;
  period: string;
  cycleId: string;
}

/* ------------------------------------------------------------------------- */
/*  Analyse intelligente (IA locale + enrichissement LLM optionnel)          */
/* ------------------------------------------------------------------------- */

export type AiRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AiInsightTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type AiAnomalySeverity = 'low' | 'medium' | 'high';
export type AiPriority = 'high' | 'medium' | 'low';

export interface AiProviderInfo {
  mode: 'local' | 'llm';
  name: string;
  model: string | null;
}

export interface AiInsight {
  title: string;
  detail: string;
  tone: AiInsightTone;
}

export interface AiRecommendation {
  title: string;
  detail: string;
  priority: AiPriority;
}

export interface AiAnomaly {
  id: string;
  severity: AiAnomalySeverity;
  title: string;
  detail: string;
  metric?: number;
}

export interface AiRiskFactor {
  label: string;
  points: number;
  detail: string;
}

export interface AiMemberRisk {
  userId: string;
  memberCode: string;
  fullName: string;
  score: number;
  level: AiRiskLevel;
  paidMonths: number;
  capital: number;
  debt: number;
  openClaims: number;
  mainFactor: string;
  projectedNet: number;
}

export interface AiForecastMonth {
  month: number;
  label: string;
  actual: number | null;
  projected: number | null;
}

export interface AiInsights {
  generatedAt: string;
  provider: AiProviderInfo;
  cycle: Cycle;
  summary: string;
  highlights: AiInsight[];
  recommendations: AiRecommendation[];
  metrics: {
    totalSavings: number;
    totalInterest: number;
    totalDebt: number;
    projectedSavings: number;
    projectedInterest: number;
    projectedDebt: number;
    projectedPayout: number;
    averageRisk: number;
    highRiskMembers: number;
    anomalyCount: number;
    openClaims: number;
    members: number;
    currentMonth: number;
  };
  forecast: {
    months: AiForecastMonth[];
    confidence: number;
    method: string;
    projectedSavings: number;
    projectedInterest: number;
    projectedDebt: number;
    projectedPayout: number;
  };
  riskScores: AiMemberRisk[];
  anomalies: AiAnomaly[];
}

export interface AiAskResponse {
  question: string;
  answer: string;
  provider: AiProviderInfo;
  sources: string[];
}

export interface UpdateCyclePeriodResult extends Cycle {
  /** Début et fin de l'exercice actif. */
}

export interface ResetDatabaseResult {
  reseedDemo: boolean;
  members: number;
}

export interface AdminMemberDeleted {
  id: string;
  memberCode: string;
  fullName: string;
}

export interface MemberAiAdvice {
  generatedAt: string;
  provider: AiProviderInfo;
  risk: {
    score: number;
    level: AiRiskLevel;
    factors: AiRiskFactor[];
  };
  projection: {
    capital: number;
    dividend: number;
    debt: number;
    net: number;
    projectedInterest: number;
  };
  tips: AiInsight[];
}

/* ------------------------------------------------------------------------- */
/*  Diffusion de mails                                                          */
/* ------------------------------------------------------------------------- */

export type EmailStatus = 'PENDING' | 'SENT' | 'FAILED';

export interface EmailOutbox {
  id: string;
  kind: string;
  recipientPhone: string;
  recipientEmail: string | null;
  subject: string;
  status: EmailStatus;
  sentAt: string | null;
  error: string | null;
  createdAt: string;
}

export interface MailsSummary {
  total: number;
  pending: number;
  sent: number;
  failed: number;
  mails: EmailOutbox[];
}

export interface BroadcastMailResult {
  sent: number;
}

export interface MailSendResult {
  id: string;
  sent: boolean;
  error?: string;
}

/* ------------------------------------------------------------------------- */
/*  Paramètres globaux (taux d'intérêt, mode 404)                              */
/* ------------------------------------------------------------------------- */

export interface AdminSettings {
  interestRatePercent: number;
  maintenance404: boolean;
  monthlySavings: number;
  monthlySocial: number;
  cycleId: string;
  cycleName: string;
}

/* ------------------------------------------------------------------------- */
/*  Validation de paiement (cotisations à valider par le membre)              */
/* ------------------------------------------------------------------------- */

export interface PendingContribution {
  id: string;
  userId: string;
  memberCode: string;
  fullName: string;
  month: number;
  amount: number;
  createdAt: string;
}

/* ------------------------------------------------------------------------- */
/*  Évolution des cotisations                                                  */
/* ------------------------------------------------------------------------- */

export interface EvolutionMonth {
  month: number;
  label: string;
  total: number;
}

export interface EvolutionSeries {
  memberCode: string;
  fullName: string;
  monthly: number[];
}

export interface EvolutionData {
  cycle: Cycle;
  months: EvolutionMonth[];
  series: EvolutionSeries[];
}
