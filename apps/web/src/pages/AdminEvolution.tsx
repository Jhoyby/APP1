import { TrendingUp, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Alert } from '../components/Toast';
import type { EvolutionData, EvolutionMonth } from '../types';
import { formatCDF } from '../utils/format';

export function AdminEvolution() {
  const [evolution, setEvolution] = useState<EvolutionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setEvolution(await api.get<EvolutionData>('/api/admin/evolution'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <div className="loading-state"><div className="skeleton skeleton--hero" /><div className="skeleton-grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton skeleton--stat" />)}</div><p>Chargement de l’évolution des cotisations…</p></div>;
  }
  if (error && !evolution) {
    return <Alert variant="error" title="Chargement impossible">{error}</Alert>;
  }
  if (!evolution) return null;

  const { cycle, months, series } = evolution;
  const max = Math.max(1, ...months.map((month: EvolutionMonth) => month.total));
  const svgWidth = 640;
  const svgHeight = 180;
  const xStep = months.length > 1 ? (svgWidth - 32) / (months.length - 1) : 0;
  const points = months
    .map((month, index) => `${16 + index * xStep},${svgHeight - 12 - (month.total / max) * (svgHeight - 36)}`)
    .join(' ');

  return (
    <div className="page-stack">
      {error && <Alert variant="warning">{error}</Alert>}

      <section className="hero-card hero-card--admin">
        <div className="hero-card__content">
          <span className="hero-card__eyebrow"><TrendingUp size={15} /> Cotisations — {cycle.name}</span>
          <h2>Évolution des cotisations 📈</h2>
          <p>Suivi mensuel des cotisations versées par tous les membres sur l’exercice en cours.</p>
          <div className="hero-card__meta">
            <span><Wallet size={15} /> Total cumulé : {formatCDF(months.reduce((total, month) => total + month.total, 0))}</span>
            <span>{cycle.status === 'ACTIVE' ? 'Exercice en cours' : 'Exercice clôturé'}</span>
          </div>
        </div>
      </section>

      <Card title="Évolution mensuelle" subtitle="Cotisations totales versées par mois (tous membres confondus)" icon={<TrendingUp size={19} />}>
        {months.every((month) => month.total === 0) ? (
          <EmptyState icon={<TrendingUp size={26} />} title="Aucune cotisation enregistrée" description="Une fois les cotisations enregistrées, l’évolution apparaîtra ici." />
        ) : (
          <>
            <svg className="evolution-chart" width={svgWidth} height={svgHeight} viewBox={`0 0 ${svgWidth} ${svgHeight}`} role="img" aria-label="Évolution mensuelle des cotisations">
              {months.map((month, index) => (
                <text key={month.month} className="evolution-chart__label" x={16 + index * xStep} y={svgHeight - 2} fontSize="8" textAnchor="middle">
                  M{month.month}
                </text>
              ))}
              <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" className="evolution-chart__line" />
              {months.map((month, index) => (
                <circle key={month.month} cx={16 + index * xStep} cy={svgHeight - 12 - (month.total / max) * (svgHeight - 36)} r="3" fill="var(--green-600)" />
              ))}
            </svg>
            <div className="evolution-legend">
              {months.map((month) => (
                <span key={month.month} className="evolution-legend__item"><strong>M{month.month}</strong> {formatCDF(month.total)}</span>
              ))}
            </div>
          </>
        )}
      </Card>

      <Card title="Série par membre" subtitle="Cotisations mensuelles du membre sur l’exercice (0 = aucune cotisation)" icon={<Wallet size={19} />}>
        {series.length === 0 ? (
          <EmptyState icon={<Wallet size={24} />} title="Aucun membre" />
        ) : (
          <div className="table-responsive">
            <table className="data-table data-table--striped">
              <thead>
                <tr><th>Membre</th>{months.map((month) => <th key={month.month} className="text-right">M{month.month}</th>)}<th className="text-right">Total</th></tr>
              </thead>
              <tbody>
                {series.map((entry) => (
                  <tr key={entry.memberCode}>
                    <td><strong>{entry.fullName}</strong><small className="table-sub">{entry.memberCode}</small></td>
                    {entry.monthly.map((value, index) => (
                      <td key={months[index].month} className="text-right">{formatCDF(value)}</td>
                    ))}
                    <td className="text-right"><strong>{formatCDF(entry.monthly.reduce((total, value) => total + value, 0))}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
