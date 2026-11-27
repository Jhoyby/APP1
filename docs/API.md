# Contrat API ECOFORCE v1

Base URL : `http://localhost:3001`. Toutes les réponses sont en JSON sauf `/api/admin/cycle/report` (CSV).
Authentification : `Authorization: Bearer <token>`.

## Santé
- `GET /api/health` → `{ status, service, version, time }`

## Authentification
| Méthode | Endpoint | Body | Réponse |
|---|---|---|---|
| POST | `/api/auth/member/login` | `{ name, password, deviceKey? }` (`name` = nom du membre attribué par l'admin, insensible à la casse ; `password` = mot de passe attribué par l'admin ; `identifier`/`fullName`/`phone` acceptés en alias) | `{ token, member, requiresPasswordChange }` |
| POST | `/api/auth/password/change` | `{ currentPassword, newPassword }` (nouveau mot de passe : 10 caractères minimum, majuscule, minuscule, chiffre, symbole) | `{ token }` |
| GET | `/api/auth/me` | — | profil membre |
| POST | `/api/auth/admin/login` | `{ username, password }` | `{ token, admin }` |
| GET | `/api/auth/admin/me` | — | profil admin |

Verrouillage : 5 échecs membre → 15 min. Session admin : 30 min d’inactivité.

## Espace membre (token MEMBER)
- `GET /api/member/dashboard` →
  ```ts
  {
    member: { id, memberCode, fullName, monthlyCommitment, socialFund },
    cycle: { id, name, startDate, endDate, status, currentMonth, daysRemaining, progressPct },
    savings: { capitalCents, socialCents, paidMonths, monthsLeft, remainingCents, progressPct, contributions: [{id, month, amount, fundType, date}] },
    debts: [{ id, initialPrincipal, balance, accruedInterest, nextMonthInterest, nextMonthAmount, status, createdAt, lastCompoundedAt, monthsCompounded }],
    estimation: { capital, dividend, totalInterest, totalSavings, debt, net },
    notifications: [{ id, type, title, message, dueDate, isRead, createdAt }],
    ledger: [{ id, type, amount, balanceAfter, description, createdAt, recordedBy }],
    audit: [{ id, actorId, action, targetUserId, details, createdAt }],
    claims: [{ id, category, description, proofImageUrl, status, adminResponse, createdAt, resolvedAt }]
  }
  ```
  > Les montants du dashboard (`debts`, `estimation`, `ledger`) sont en **unités monétaires** (FC). Les champs `savings.*Cents` sont en centimes.
- `GET /api/member/claims` → liste des réclamations
- `POST /api/member/claims` → `{ category: 'MISSING_CONTRIBUTION'|'DEBT_CALCULATION'|'OTHER', description, proofImage?: dataURL image }`
- `PATCH /api/member/notifications/:id/read`
- `GET /api/member/history` → palmarès des exercices clos
- `GET /api/member/pending-contributions` → paiements en attente de validation (cotisations avec consentement à valider)
- `POST /api/member/contributions/:id/accept` → le membre valide la cotisation en attente (elle entre alors dans l’épargne)
- `POST /api/member/contributions/:id/refuse` → le membre abandonne la cotisation en attente
- `GET /api/member/ai/advice` → conseil personnalisé :
  ```ts
  {
    generatedAt, provider: { mode: 'local'|'llm', name, model },
    risk: { score, level: 'LOW'|'MEDIUM'|'HIGH'|'CRITICAL', factors: [{ label, points, detail }] },
    projection: { capital, dividend, debt, net, projectedInterest },
    tips: [{ title, detail, tone: 'success'|'warning'|'danger'|'info' }]
  }
  ```
  > Le score de risque va de 0 (sain) à 100 (critique). Aucune donnée personnelle sensible n’est transmise.

## Espace administrateur (token ADMIN)
- `GET /api/admin/overview` → `{ cycle, members, totalSavings, totalInterest, totalDebt, openClaims, monthContributions }`
- `GET /api/admin/members` → liste simple
- `GET /api/admin/members/details` → liste avec épargne, mois payés, dette
- `POST /api/admin/members` → `{ fullName, phone, monthlyCommitment, socialFund?, password? }` → renvoie `initialPassword` (mot de passe attribué au membre, à communiquer une seule fois ; généré si `password` vide)
- `PATCH /api/admin/members/:id` → `{ fullName?, phone?, monthlyCommitment?, socialFund?, isActive?, resetPassword?, newPassword? }` → `resetPassword` réattribue un mot de passe généré (renvoyé `initialPassword`), `newPassword` fixe le mot de passe choisi par l'admin
- `POST /api/admin/contributions` → `{ memberId, monthNumber, amount, fundType?: 'SAVINGS'|'SOCIAL', paymentDate? }`
- `POST /api/admin/debts` → `{ memberId, principal }`
- `GET /api/admin/debts` → dettes avec `memberName`, `memberCode`, `userId`
- `POST /api/admin/debts/:id/repay` → `{ amount }`
- `GET /api/admin/claims?status=` → réclamations
- `PATCH /api/admin/claims/:id` → `{ status, adminResponse?, regularization?: {month, amount, fundType?} }`
- `GET /api/admin/ledger?limit=100`, `GET /api/admin/audit?limit=100`
- `GET /api/admin/cycle/close-preview?cycleId=` →
  ```ts
  { cycle, totals: { members, totalSavings, totalInterest, totalDebt, totalPayout },
    members: [{ userId, memberCode, fullName, paidMonths, capital, dividend, debtDeducted, net }], generatedAt }
  ```
- `POST /api/admin/cycle/close` → `{ cycleId? }` (clôture + création du cycle suivant)
- `GET /api/admin/cycle/report?cycleId=` → CSV
- `GET /api/admin/cycle/history` → cycles
- `POST /api/admin/cycle/apply-interest` → `{ cycleId?, period? }` (déclenchement manuel)
- `POST /api/admin/cycle/reminders` → génère les rappels J-5
- `GET /api/admin/payouts?cycleId=` → tableau de répartition enregistré
- `GET /api/admin/settings` → `{ interestRatePercent, maintenance404, monthlySavings, monthlySocial, cycleId, cycleName }`
- `PATCH /api/admin/settings` → `{ interestRatePercent?, maintenance404?, monthlySavings?, monthlySocial?, applyMonthlyToAllMembers? }` — modifie le taux d’intérêt du cycle actif, les montants mensuels standards (épargne et fonds social), applique ces montants à tous les membres et/ou active le mode 404 (toutes les API renvoient 404)
- `GET /api/admin/mails` → `{ total, pending, sent, failed, mails: EmailOutbox[] }`
- `GET /api/admin/mails/:id` → un mail de l’outbox
- `POST /api/admin/mails/broadcast` → `{ subject?, body?, includeSuspended? }` → `{ sent }` — enregistre un mail pour chaque membre actif
- `POST /api/admin/mails/:id/send` → renvoie le mail (`{ id, sent, error? }`), via SMTP si configuré, sinon le statut d’échec
- `GET /api/admin/evolution` → `{ cycle, months: [{ month, label, total }], series: [{ memberCode, fullName, monthly: number[12] }] }`

Conventions : les montants sont en **FC** (francs congolais) dans les descriptions ; les centimes sont conservés côté stockage.

## Analyse intelligente (token ADMIN)
- `GET /api/admin/ai/insights?refresh=1` → synthèse complète :
  ```ts
  {
    generatedAt, provider: { mode: 'local'|'llm', name, model },
    cycle,
    summary: string,
    highlights: [{ title, detail, tone }],
    recommendations: [{ title, detail, priority: 'high'|'medium'|'low' }],
    metrics: {
      totalSavings, totalInterest, totalDebt,
      projectedSavings, projectedInterest, projectedDebt, projectedPayout,
      averageRisk, highRiskMembers, anomalyCount, openClaims, members, currentMonth
    },
    forecast: {
      months: [{ month, label, actual, projected }],
      confidence, method,
      projectedSavings, projectedInterest, projectedDebt, projectedPayout
    },
    riskScores: [{ userId, memberCode, fullName, score, level, paidMonths, capital, debt, openClaims, mainFactor, projectedNet }],
    anomalies: [{ id, severity: 'low'|'medium'|'high', title, detail, metric? }]
  }
  ```
  Résultat mis en cache 60 s ; `refresh=1` force le recalcul.
- `GET /api/admin/ai/risk-scores` → `{ generatedAt, provider, cycle, riskScores }`
- `GET /api/admin/ai/forecast` → `{ generatedAt, provider, cycle, forecast }`
- `POST /api/admin/ai/ask` → `{ question }` (3 à 500 caractères) → `{ question, answer, provider, sources }`

Le moteur par défaut est **local** (régression linéaire, z-score, scoring pondéré) et ne requiert aucune clé.
Un LLM peut enrichir la narration si `AI_PROVIDER` est défini (`openai`, `anthropic`, `gemini`, `ollama`) ;
en cas d’échec, l’API retombe silencieusement sur le moteur local. Seuls des agrégats anonymisés sont envoyés.

## Codes d’erreur
`400` validation métier · `401` authentification · `403` accès refusé / mot de passe à changer · `404` ressource absente.
Format : `{ statusCode, message, error }`.
