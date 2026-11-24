import { Award, History, Landmark, RefreshCw, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { StatCard } from '../components/StatCard';
import { Alert } from '../components/Toast';
import type { MemberHistoryItem } from '../types';
import { formatCDF } from '../utils/format';

export function MemberHistory() {
  const [history, setHistory] = useState<MemberHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setHistory(await api.get<MemberHistoryItem[]>('/api/member/history'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = history.reduce(
    (acc, item) => ({
      capital: acc.capital + (item.capital || 0),
      dividend: acc.dividend + (item.dividend || 0),
      debt: acc.debt + (item.debtDeducted || 0),
      net: acc.net + (item.net || 0),
    }),
    { capital: 0, dividend: 0, debt: 0, net: 0 },
  );

  return (
    <div className="page-stack">
      <Card title="Palmarès des exercices clos" subtitle="Parts définitives calculées à la clôture" icon={<History size={19} />} actions={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Actualiser</button>}>
        {error && <Alert variant="error">{error}</Alert>}
        {loading ? (
          <div className="loading-state loading-state--inline"><div className="skeleton skeleton--wide" /><p>Chargement de l’historique…</p></div>
        ) : history.length === 0 ? (
          <EmptyState icon={<Award size={28} />} title="Aucun exercice clôturé" description="Vos résultats apparaîtront ici dès la clôture du premier exercice de 12 mois." />
        ) : (
          <>
            <div className="stats-grid stats-grid--four">
              <StatCard label="Capital total restitué" value={formatCDF(totals.capital)} icon={<Landmark size={19} />} tone="green" />
              <StatCard label="Dividendes perçus" value={formatCDF(totals.dividend)} icon={<TrendingUp size={19} />} tone="blue" />
              <StatCard label="Dettes déduites" value={formatCDF(totals.debt)} icon={<Award size={19} />} tone="rose" />
              <StatCard label="Net total perçu" value={formatCDF(totals.net)} icon={<Award size={19} />} tone="amber" />
            </div>
            <div className="table-responsive">
              <table className="data-table data-table--striped">
                <thead>
                  <tr><th>Exercice</th><th className="text-right">Capital</th><th className="text-right">Dividende</th><th className="text-right">Dette déduite</th><th className="text-right">Net perçu</th></tr>
                </thead>
                <tbody>
                  {history.map((item, index) => (
                    <tr key={`${item.cycleName}-${index}`}>
                      <td><strong>{item.cycleName}</strong></td>
                      <td className="text-right">{formatCDF(item.capital)}</td>
                      <td className="text-right text-green">+ {formatCDF(item.dividend)}</td>
                      <td className="text-right text-rose">− {formatCDF(item.debtDeducted)}</td>
                      <td className="text-right"><strong>{formatCDF(item.net)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
