import {
  ArrowRight,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  Euro,
  Clock3,
  FileText,
  History,
  Landmark,
  LogOut,
  PiggyBank,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { DebtCard } from '../components/DebtCard';
import { EmptyState } from '../components/EmptyState';
import { MonthGauge } from '../components/MonthGauge';
import { ProgressBar } from '../components/ProgressBar';
import { StatCard } from '../components/StatCard';
import { Alert } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import type { Claim, MemberAiAdvice, MemberDashboard as DashboardData, AiRiskLevel, PendingContribution } from '../types';
import {
  AUDIT_ACTION_LABELS,
  CLAIM_CATEGORY_LABELS,
  CLAIM_STATUS_LABELS,
  formatCents,
  formatDate,
  formatDateTime,
  formatCDF,
  statusTone,
} from '../utils/format';

const AI_RISK_LABELS: Record<AiRiskLevel, string> = {
  LOW: 'faible',
  MEDIUM: 'modéré',
  HIGH: 'élevé',
  CRITICAL: 'critique',
};

const AI_RISK_TONES: Record<AiRiskLevel, 'success' | 'warning' | 'danger'> = {
  LOW: 'success',
  MEDIUM: 'warning',
  HIGH: 'danger',
  CRITICAL: 'danger',
};

export function MemberDashboard() {
  const { member: authMember, logoutMember } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [advice, setAdvice] = useState<MemberAiAdvice | null>(null);
  const [adviceError, setAdviceError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await api.get<DashboardData>('/api/member/dashboard'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let active = true;
    api
      .get<MemberAiAdvice>('/api/member/ai/advice')
      .then((result) => {
        if (active) setAdvice(result);
      })
      .catch((err) => {
        if (active) setAdviceError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const [pendingPayments, setPendingPayments] = useState<PendingContribution[]>([]);
  const [validatingId, setValidatingId] = useState<string | null>(null);

  const loadPending = useCallback(async () => {
    try {
      setPendingPayments(await api.get<PendingContribution[]>('/api/member/pending-contributions'));
    } catch {
      /* pas de paiement en attente ou endpoint indisponible */
    }
  }, []);

  useEffect(() => {
    void loadPending();
  }, [loadPending]);

  const validatePayment = async (id: string, action: 'accept' | 'refuse') => {
    setValidatingId(id);
    try {
      await api.post(`/api/member/contributions/${encodeURIComponent(id)}/${action}`);
      setPendingPayments((current) => current.filter((item) => item.id !== id));
      void load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setValidatingId(null);
    }
  };

  const markRead = async (id: string) => {
    try {
      await api.patch(`/api/member/notifications/${encodeURIComponent(id)}/read`);
      setData((current) =>
        current ? { ...current, notifications: current.notifications.map((item) => (item.id === id ? { ...item, isRead: true } : item)) } : current,
      );
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (loading) {
    return (
      <div className="loading-state">
        <div className="skeleton skeleton--hero" />
        <div className="skeleton-grid">{[0, 1, 2, 3].map((index) => <div key={index} className="skeleton skeleton--stat" />)}</div>
        <div className="skeleton skeleton--wide" />
        <p>Chargement de vos données financières…</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <Alert variant="error" title="Impossible d’afficher le tableau de bord" action={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Réessayer</button>}>
        {error}
      </Alert>
    );
  }

  if (!data) return null;

  const { cycle, savings, debts, estimation, notifications, ledger, audit, claims } = data;
  const member = data.member || authMember;
  const activeDebts = debts.filter((debt) => debt.status === 'ACTIVE');
  const totalNextMonth = activeDebts.reduce((sum, debt) => sum + debt.nextMonthAmount, 0);
  const unread = notifications.filter((item) => !item.isRead).length;

  return (
    <div className="page-stack">
      {error && <Alert variant="warning" title="Mise à jour partielle">{error}</Alert>}

      <section className="hero-card">
        <div className="hero-card__content">
          <span className="hero-card__eyebrow"><CalendarDays size={15} /> {cycle.name} — Suivi de l’épargne</span>
          <h2>
            Bonjour {member?.fullName?.split(' ')[0] || 'membre'} 👋
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              style={{ marginLeft: 12, verticalAlign: 'middle' }}
              onClick={() => { logoutMember(); navigate('/', { replace: true }); }}
            >
              <LogOut size={15} /> Se déconnecter
            </button>
          </h2>
          <p className="hero-card__sub">
            Vous êtes au <strong>mois {cycle.currentMonth || 1} sur 12</strong> de votre exercice.
            {typeof cycle.daysRemaining === 'number' && cycle.daysRemaining > 0 && (
              <> Il reste <strong>{cycle.daysRemaining} jours</strong> avant la clôture.</>
            )}
          </p>
          <div className="hero-card__meta">
            <span><ShieldCheck size={15} /> {member?.memberCode}</span>
            <span><Euro size={15} /> Cotisation mensuelle : {formatCDF(member?.monthlyCommitment || 0)}</span>
          </div>
        </div>
        <div className="hero-card__gauge">
          <MonthGauge paidMonths={savings.paidMonths} currentMonth={cycle.currentMonth} progressPct={savings.progressPct} />
        </div>
      </section>

      {pendingPayments.length > 0 && (
        <Card
          title="Validation de paiement"
          subtitle="Confirmez le montant et le mois avant validation"
          icon={<CheckCircle2 size={19} />}
          actions={<span className="pill pill--soft">{pendingPayments.length} paiement(s) à valider</span>}
        >
          <Alert variant="info" title="Information à valider">
            Votre paiement est en attente de validation : vérifiez le montant et le mois avant d’approuver. Si vous n’êtes pas d’accord, vous pouvez abandonner la demande.
          </Alert>
          <div className="ai-tips">
            {pendingPayments.map((payment) => (
              <div key={payment.id} className="ai-tip ai-tip--warning">
                <CheckCircle2 size={17} className="ai-tip__icon" />
                <div>
                  <strong>{payment.fullName} ({payment.memberCode})</strong>
                  <p>
                    Cotisation mensuelle du mois {payment.month} : <strong>{formatCDF(payment.amount)}</strong>
                    <span className="muted"> · enregistré le {formatDateTime(payment.createdAt)}</span>
                  </p>
                  <div className="payment-actions">
                    <button type="button" className="btn btn--primary btn--sm" disabled={validatingId === payment.id} onClick={() => void validatePayment(payment.id, 'accept')}>
                      <Check size={15} /> {validatingId === payment.id ? 'Validation…' : 'Valider le paiement'}
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm" disabled={validatingId === payment.id} onClick={() => void validatePayment(payment.id, 'refuse')}>
                      Refuser
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {estimation.debt >= Math.max((member?.monthlyCommitment || 0) * 3, 100) && (
        <Alert variant="error" title="Dette importante — remboursement recommandé">
          Votre dette active s’élève à <strong>{formatCDF(estimation.debt)}</strong>. Pensez à la rembourser rapidement pour limiter les intérêts et préserver votre part finale.
        </Alert>
      )}

      <div className="stats-grid">
        <StatCard label="Capital épargné" value={formatCents(savings.capitalCents)} hint={`${savings.paidMonths}/12 mois cotisés`} icon={<PiggyBank size={20} />} tone="green" />
        <StatCard label="Reste à cotiser" value={formatCents(savings.remainingCents)} hint={`${savings.monthsLeft} mois restants`} icon={<Clock3 size={20} />} tone="amber" />
        <StatCard label="Encours de dette" value={formatCDF(estimation.debt)} hint={activeDebts.length ? `${activeDebts.length} dette(s) active(s)` : 'Aucune dette active'} icon={<TrendingDown size={20} />} tone="rose" />
        <StatCard label="Part finale estimée" value={formatCDF(estimation.net)} hint="Capital + dividende − dette" icon={<Landmark size={20} />} tone="blue" />
      </div>

      <div className="two-column">
        <Card title="Votre progression" subtitle="Cotisations de l’exercice en cours" icon={<Wallet size={19} />}>
          <ProgressBar value={savings.progressPct} label={`${savings.paidMonths} mois payés sur 12`} />
          <div className="detail-list">
            <div><span>Cotisation mensuelle</span><strong>{formatCDF(member?.monthlyCommitment || 0)}</strong></div>
            <div><span>Total versé (épargne)</span><strong>{formatCents(savings.capitalCents)}</strong></div>
            <div><span>Fonds social versé</span><strong>{formatCents(savings.socialCents)}</strong></div>
            <div><span>Reste à verser</span><strong>{formatCents(savings.remainingCents)}</strong></div>
          </div>
          {savings.contributions.length > 0 && (
            <div className="contribution-list">
              <h3>Dernières cotisations</h3>
              {savings.contributions.slice(-4).reverse().map((item) => (
                <div key={item.id} className="contribution-row">
                  <span className="contribution-row__month">M{item.month}</span>
                  <span>{item.fundType === 'SOCIAL' ? 'Fonds social' : 'Épargne'}</span>
                  <span className="muted">{formatDate(item.date)}</span>
                  <strong>{formatCDF(item.amount)}</strong>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Estimation de votre part finale" subtitle="Au prorata de votre épargne" icon={<Landmark size={19} />} accent>
          <div className="estimation-list">
            <div><span>Capital restitué</span><strong>{formatCDF(estimation.capital)}</strong></div>
            <div><span>Dividende estimé</span><strong className="text-green">+ {formatCDF(estimation.dividend)}</strong></div>
            <div><span>Intérêts générés par la caisse</span><strong>{formatCDF(estimation.totalInterest)}</strong></div>
            <div><span>Épargne totale du groupe</span><strong>{formatCDF(estimation.totalSavings)}</strong></div>
            <div><span>Dette déduite</span><strong className="text-rose">− {formatCDF(estimation.debt)}</strong></div>
          </div>
          <div className="estimation-total">
            <span>Part nette estimée</span>
            <strong>{formatCDF(estimation.net)}</strong>
          </div>
          <p className="hint-text">Simulation indicative : le montant définitif est calculé lors de la clôture de l’exercice.</p>
        </Card>
      </div>

      <Card
        title="Conseil de l’assistant IA"
        subtitle="Analyse personnalisée de votre épargne et de vos échéances"
        icon={<Sparkles size={19} />}
        actions={advice && <span className="pill pill--soft">{advice.provider.mode === 'llm' ? 'Analyse enrichie' : 'Analyse locale'}</span>}
      >
        {adviceError ? (
          <p className="hint-text">L’analyse personnalisée est momentanément indisponible. Vos données restent consultables ci-dessus.</p>
        ) : !advice ? (
          <p className="hint-text">Analyse de votre situation en cours…</p>
        ) : (
          <>
            <div className="ai-advice-head">
              <div className={`ai-risk-ring ai-risk-ring--${AI_RISK_TONES[advice.risk.level]}`}>
                <strong>{advice.risk.score}</strong>
                <span>/100</span>
              </div>
              <div>
                <strong>Niveau de risque {AI_RISK_LABELS[advice.risk.level]}</strong>
                <p className="hint-text">
                  Part nette projetée à la clôture : <strong>{formatCDF(advice.projection.net)}</strong>
                  {advice.projection.debt > 0 && <> · dette déduite {formatCDF(advice.projection.debt)}</>}
                </p>
              </div>
            </div>
            <div className="ai-tips">
              {advice.tips.map((tip) => (
                <div key={tip.title} className={`ai-tip ai-tip--${tip.tone}`}>
                  <Sparkles size={17} className="ai-tip__icon" />
                  <div>
                    <strong>{tip.title}</strong>
                    <p>{tip.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <Card
        title="Mes dettes"
        subtitle={activeDebts.length ? `Simulation sur ${activeDebts.length} dette(s) active(s)` : 'Aucun prêt en cours'}
        icon={<TrendingDown size={19} />}
        actions={<span className="pill pill--soft">Total estimé le mois prochain : {formatCDF(totalNextMonth)}</span>}
      >
        {debts.length === 0 ? (
          <EmptyState icon={<Check size={26} />} title="Aucune dette enregistrée" description="Vous n’avez aucun prêt en cours pour cet exercice. Continuez à épargner sereinement !" />
        ) : (
          <div className="debt-list">{debts.map((debt) => <DebtCard key={debt.id} debt={debt} />)}</div>
        )}
      </Card>

      <div className="two-column">
        <Card
          title="Notifications"
          subtitle={unread ? `${unread} non lue(s)` : 'Tout est à jour'}
          icon={<BellRing size={19} />}
          actions={<span className="badge badge--warning">{unread}</span>}
        >
          {notifications.length === 0 ? (
            <EmptyState icon={<BellRing size={24} />} title="Aucune notification" description="Vous serez alerté ici des échéances et des décisions vous concernant." />
          ) : (
            <div className="notification-list">
              {notifications.map((item) => (
                <div key={item.id} className={`notification ${item.isRead ? '' : 'is-unread'}`}>
                  <div className="notification__body">
                    <div className="notification__heading">
                      <strong>{item.title}</strong>
                      <small>{formatDateTime(item.createdAt)}</small>
                    </div>
                    <p>{item.message}</p>
                    {item.dueDate && <span className="notification__due">Échéance : {formatDate(item.dueDate)}</span>}
                  </div>
                  {!item.isRead && <button type="button" className="btn btn--ghost btn--sm" onClick={() => void markRead(item.id)}>Marquer lu</button>}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Dernières opérations" subtitle="Grand livre de votre compte" icon={<FileText size={19} />} actions={<Link to="/historique" className="link">Historique <ArrowRight size={15} /></Link>}>
          {ledger.length === 0 ? (
            <EmptyState icon={<FileText size={24} />} title="Aucune opération" description="Vos cotisations et remboursements apparaîtront ici." />
          ) : (
            <div className="table-responsive">
              <table className="data-table">
                <thead><tr><th>Date</th><th>Opération</th><th className="text-right">Montant</th></tr></thead>
                <tbody>
                  {ledger.slice(0, 8).map((entry) => (
                    <tr key={entry.id}>
                      <td className="muted nowrap">{formatDate(entry.createdAt)}</td>
                      <td>
                        <span className={`badge badge--${entry.amount >= 0 ? 'success' : 'danger'}`}>{entry.type.replaceAll('_', ' ')}</span>
                        <small className="table-sub">{entry.description}</small>
                      </td>
                      <td className="text-right nowrap"><strong>{formatCDF(entry.amount)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="two-column">
        <Card title="Journal d’audit" subtitle="Actions enregistrées vous concernant" icon={<ShieldCheck size={19} />}>
          {audit.length === 0 ? (
            <EmptyState icon={<ShieldCheck size={24} />} title="Aucune action enregistrée" />
          ) : (
            <div className="timeline">
              {audit.slice(0, 6).map((entry) => (
                <div key={entry.id} className="timeline__item">
                  <span className="timeline__dot" />
                  <div>
                    <strong>{AUDIT_ACTION_LABELS[entry.action] || entry.action.replaceAll('_', ' ')}</strong>
                    <small>{formatDateTime(entry.createdAt)}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Mes réclamations" subtitle="Suivi de vos demandes" icon={<FileText size={19} />} actions={<Link to="/reclamations" className="link">Gérer <ArrowRight size={15} /></Link>}>
          {claims.length === 0 ? (
            <EmptyState icon={<FileText size={24} />} title="Aucune réclamation" description="Un problème de cotisation ou de calcul ? Signalez-le depuis la page Réclamations." action={<Link className="btn btn--primary btn--sm" to="/reclamations">Faire une réclamation</Link>} />
          ) : (
            <div className="claim-mini-list">
              {claims.slice(0, 5).map((claim: Claim) => (
                <div key={claim.id} className="claim-mini">
                  <div>
                    <strong>{CLAIM_CATEGORY_LABELS[claim.category] || claim.category}</strong>
                    <small>{formatDate(claim.createdAt)}</small>
                  </div>
                  <span className={`badge badge--${statusTone(claim.status)}`}>{CLAIM_STATUS_LABELS[claim.status] || claim.status}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="page-footer-links">
        <Link to="/historique" className="footer-link"><History size={17} /> Consulter l’historique des exercices</Link>
        <Link to="/reclamations" className="footer-link"><FileText size={17} /> Faire une réclamation</Link>
      </div>
    </div>
  );
}
