import { ArrowRight, CalendarCheck, Euro, ClipboardList, HandHeart, PiggyBank, RefreshCw, TrendingDown, Users, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { MonthGauge } from '../components/MonthGauge';
import { StatCard } from '../components/StatCard';
import { Alert } from '../components/Toast';
import type { AdminOverview as OverviewData } from '../types';
import { formatDate, formatCDF } from '../utils/format';

const QUICK_LINKS = [
  { to: '/admin/membres', label: 'Gérer les membres', description: 'Créer un compte, modifier un engagement', icon: Users },
  { to: '/admin/finances', label: 'Opérations financières', description: 'Cotisations, prêts, remboursements', icon: Wallet },
  { to: '/admin/reclamations', label: 'Traiter les réclamations', description: 'Répondre et régulariser en un clic', icon: ClipboardList },
  { to: '/admin/cloture', label: 'Clôturer l’exercice', description: 'Rapport de répartition prorata', icon: CalendarCheck },
];

export function AdminOverview() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [periodSaving, setPeriodSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const overview = await api.get<OverviewData>('/api/admin/overview');
      setData(overview);
      setPeriodStart(overview.cycle.startDate.slice(0, 10));
      setPeriodEnd(overview.cycle.endDate.slice(0, 10));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const savePeriod = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPeriodSaving(true);
    setError('');
    try {
      await api.post('/api/admin/cycle/period', { startDate: periodStart, endDate: periodEnd });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPeriodSaving(false);
    }
  };

  if (loading) {
    return <div className="loading-state"><div className="skeleton skeleton--hero" /><div className="skeleton-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton skeleton--stat" />)}</div><p>Chargement de la vue d’ensemble…</p></div>;
  }

  if (error && !data) {
    return <Alert variant="error" title="Chargement impossible" action={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Réessayer</button>}>{error}</Alert>;
  }

  if (!data) return null;

  const { cycle } = data;

  return (
    <div className="page-stack">
      {error && <Alert variant="warning">{error}</Alert>}
      <section className="hero-card hero-card--admin">
        <div className="hero-card__content">
          <span className="hero-card__eyebrow"><CalendarCheck size={15} /> {cycle.name}</span>
          <h2>Pilotage de la mutualité 🌿</h2>
          <p>
            Exercice du {formatDate(cycle.startDate)} au {formatDate(cycle.endDate)} · {cycle.status === 'ACTIVE' ? 'en cours' : 'clôturé'}
            {typeof cycle.daysRemaining === 'number' && <> · {cycle.daysRemaining} jours restants</>}
          </p>
          <div className="hero-card__meta">
            <span><Users size={15} /> {data.members} membres</span>
            <span><Euro size={15} /> Taux d’intérêt : {cycle.interestRateBps != null ? `${(cycle.interestRateBps / 100).toFixed(0)} % / mois` : '10 % / mois'}</span>
          </div>
        </div>
        <div className="hero-card__gauge">
          <MonthGauge paidMonths={Math.round(((cycle.currentMonth || 1) / 12) * 12)} currentMonth={cycle.currentMonth} progressPct={cycle.progressPct} />
        </div>
      </section>

      <div className="stats-grid stats-grid--six">
        <StatCard label="Total épargné" value={formatCDF(data.totalSavings)} hint="Cotisations de l’exercice" icon={<PiggyBank size={20} />} tone="green" />
        <StatCard label="Fonds social" value={formatCDF(data.totalSocial || 0)} hint="Cotisations sociales" icon={<Wallet size={20} />} tone="amber" />
        <StatCard label="Assistances" value={formatCDF(data.totalAssistance || 0)} hint={`Mariage ${formatCDF(data.assistanceByType?.MARIAGE || 0)} · Malade ${formatCDF(data.assistanceByType?.MALADE || 0)} · Décès ${formatCDF(data.assistanceByType?.DECES || 0)}`} icon={<HandHeart size={20} />} tone="rose" />
        <StatCard label="Intérêts générés" value={formatCDF(data.totalInterest)} hint="À répartir au prorata" icon={<Euro size={20} />} tone="blue" />
        <StatCard label="Encours des dettes" value={formatCDF(data.totalDebt)} hint="Dettes actives" icon={<TrendingDown size={20} />} tone="rose" />
        <StatCard label="Réclamations ouvertes" value={String(data.openClaims)} hint="En attente de traitement" icon={<ClipboardList size={20} />} tone="amber" />
      </div>

      <Card
        title="Définir le début et la fin de l’exercice"
        subtitle="Date du cycle actif (12 mois recommandés)"
        icon={<CalendarCheck size={19} />}
      >
        <form className="ai-ask" onSubmit={savePeriod}>
          <div className="form-row">
            <label className="field"><span>Début</span><input type="date" value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} required /></label>
            <label className="field"><span>Fin</span><input type="date" value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} required /></label>
          </div>
          <button className="btn btn--primary" type="submit" disabled={periodSaving}>{periodSaving ? 'Enregistrement…' : 'Appliquer la période'}</button>
        </form>
      </Card>

      <div className="two-column">
        <Card title="Couverture du mois" subtitle="Cotisations enregistrées ce mois-ci" icon={<Euro size={19} />}>
          <div className="big-number">{formatCDF(data.monthContributions)}</div>
          <p className="hint-text">Montant total des cotisations enregistrées pour le mois {cycle.currentMonth || 1}.</p>
          <div className="detail-list">
            <div><span>Membres inscrits</span><strong>{data.members}</strong></div>
            <div><span>Exercice</span><strong>{cycle.name}</strong></div>
            <div><span>Fin prévue</span><strong>{formatDate(cycle.endDate)}</strong></div>
          </div>
        </Card>

        <Card title="Actions rapides" subtitle="Accès direct aux modules de gestion" icon={<ArrowRight size={19} />}>
          <div className="quick-links">
            {QUICK_LINKS.map((link) => (
              <Link key={link.to} to={link.to} className="quick-link">
                <span className="quick-link__icon"><link.icon size={19} /></span>
                <span><strong>{link.label}</strong><small>{link.description}</small></span>
                <ArrowRight size={16} />
              </Link>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
