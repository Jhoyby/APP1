import { CheckCircle2, Download, FileSpreadsheet, LockKeyhole, RefreshCw, ShieldAlert, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { Alert, useToast } from '../components/Toast';
import type { ClosePreview, CloseResult, Cycle, Payout } from '../types';
import { formatDate, formatDateTime, formatCDF } from '../utils/format';

export function AdminClose() {
  const { success, error: toastError } = useToast();
  const [preview, setPreview] = useState<ClosePreview | null>(null);
  const [cycles, setCycles] = useState<Cycle[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [cycleId, setCycleId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmResetFinancials, setConfirmResetFinancials] = useState(false);
  const [resettingFinancials, setResettingFinancials] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [closedResult, setClosedResult] = useState<CloseResult | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = cycleId ? `?cycleId=${encodeURIComponent(cycleId)}` : '';
    try {
      const [previewData, history, payoutRows] = await Promise.all([
        api.get<ClosePreview>(`/api/admin/cycle/close-preview${query}`),
        api.get<Cycle[]>('/api/admin/cycle/history'),
        api.get<Payout[]>(`/api/admin/payouts${query}`),
      ]);
      setPreview(previewData);
      setCycles(history);
      setPayouts(payoutRows);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [cycleId]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = async () => {
    try {
      const query = cycleId || preview?.cycle.id ? `?cycleId=${encodeURIComponent(cycleId || preview?.cycle.id || '')}` : '';
      await api.download(`/api/admin/cycle/report${query}`, `ecoforce-rapport-${preview?.cycle.name.replace(/\s+/g, '-') || 'exercice'}.csv`);
      success('Rapport CSV téléchargé.');
    } catch (err) {
      toastError(errorMessage(err));
    }
  };

  const resetFinancials = async () => {
    setResettingFinancials(true);
    try {
      const result = await api.post<{ contributions: number; debts: number; pending: number; cycleName: string }>('/api/admin/cycle/reset-financials', {});
      setConfirmResetFinancials(false);
      success(`Cotisations et dettes remises à zéro pour ${result.cycleName} (${result.contributions} cotisation(s), ${result.debts} dette(s)).`);
      await load();
    } catch (err) {
      toastError(errorMessage(err));
    } finally {
      setResettingFinancials(false);
    }
  };

  const closeCycle = async () => {
    if (!preview) return;
    setSubmitting(true);
    try {
      const result = await api.post<CloseResult>('/api/admin/cycle/close', { cycleId: preview.cycle.id });
      setClosedResult(result);
      setConfirmOpen(false);
      success(`Exercice clôturé. Nouvel exercice actif : ${result.nextCycle.name}.`);
      await load();
    } catch (err) {
      toastError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const lines = preview?.members || [];

  return (
    <div className="page-stack">
      {error && <Alert variant="error" title="Simulation indisponible" action={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Réessayer</button>}>{error}</Alert>}
      {closedResult && (
        <Alert variant="success" title="Clôture effectuée">
          {closedResult.totals.members} parts enregistrées, total net distribué : {formatCDF(closedResult.totals.totalPayout)}. Exercice suivant : {closedResult.nextCycle.name}.
        </Alert>
      )}

      <div className="toolbar">
        <div className="toolbar__spacer" />
        <label className="inline-select">
          <span>Exercice</span>
          <select value={cycleId} onChange={(e) => { setCycleId(e.target.value); setClosedResult(null); }}>
            <option value="">Exercice actif</option>
            {cycles.map((cycle) => <option key={cycle.id} value={cycle.id}>{cycle.name} ({cycle.status === 'CLOSED' ? 'clôturé' : 'actif'})</option>)}
          </select>
        </label>
        <button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Recalculer</button>
        <button className="btn btn--ghost btn--sm" onClick={() => void exportCsv()} disabled={!preview}><Download size={15} /> Exporter CSV</button>
        <button className="btn btn--ghost btn--sm" onClick={() => setConfirmResetFinancials(true)} disabled={!preview || preview.cycle.status === 'CLOSED'}><ShieldAlert size={15} /> Vider cotisations & dettes</button>
        <button className="btn btn--primary btn--sm" onClick={() => setConfirmOpen(true)} disabled={!preview || preview.cycle.status === 'CLOSED'}><LockKeyhole size={15} /> Clôturer l’exercice</button>
      </div>

      {loading ? (
        <div className="loading-state"><div className="skeleton skeleton--hero" /><div className="skeleton-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton skeleton--stat" />)}</div><p>Calcul de la répartition prorata…</p></div>
      ) : !preview ? null : (
        <>
          <Card title={`Simulation de clôture — ${preview.cycle.name}`} subtitle={`Générée le ${formatDateTime(preview.generatedAt)} · période du ${formatDate(preview.cycle.startDate)} au ${formatDate(preview.cycle.endDate)}`} icon={<FileSpreadsheet size={19} />}>
            <div className="stats-grid stats-grid--five">
              <StatCard label="Membres concernés" value={String(preview.totals.members)} icon={<ShieldAlert size={19} />} tone="slate" />
              <StatCard label="Épargne totale" value={formatCDF(preview.totals.totalSavings)} icon={<TrendingUp size={19} />} tone="green" />
              <StatCard label="Intérêts à répartir" value={formatCDF(preview.totals.totalInterest)} icon={<TrendingUp size={19} />} tone="blue" />
              <StatCard label="Dettes déduites" value={formatCDF(preview.totals.totalDebt)} icon={<ShieldAlert size={19} />} tone="rose" />
              <StatCard label="Total à distribuer" value={formatCDF(preview.totals.totalPayout)} icon={<CheckCircle2 size={19} />} tone="amber" />
            </div>

            {lines.length === 0 ? (
              <EmptyState icon={<FileSpreadsheet size={26} />} title="Aucune répartition à afficher" description="Aucun membre n’a encore d’épargne ou de dette sur cet exercice." />
            ) : (
              <div className="table-responsive">
                <table className="data-table data-table--striped">
                  <thead>
                    <tr><th>Code</th><th>Membre</th><th className="text-right">Mois payés</th><th className="text-right">Capital</th><th className="text-right">Dividende</th><th className="text-right">Dette déduite</th><th className="text-right">Net à recevoir</th></tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => (
                      <tr key={line.userId}>
                        <td><strong>{line.memberCode}</strong></td>
                        <td>{line.fullName}</td>
                        <td className="text-right">{line.paidMonths}/12</td>
                        <td className="text-right">{formatCDF(line.capital)}</td>
                        <td className="text-right text-green">+ {formatCDF(line.dividend)}</td>
                        <td className="text-right text-rose">− {formatCDF(line.debtDeducted)}</td>
                        <td className="text-right"><strong>{formatCDF(line.net)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={3}><strong>TOTAUX</strong></td>
                      <td className="text-right"><strong>{formatCDF(preview.totals.totalSavings)}</strong></td>
                      <td className="text-right"><strong>{formatCDF(preview.totals.totalInterest)}</strong></td>
                      <td className="text-right"><strong>{formatCDF(preview.totals.totalDebt)}</strong></td>
                      <td className="text-right"><strong>{formatCDF(preview.totals.totalPayout)}</strong></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>

          <Card title="Répartition enregistrée" subtitle="Parts déjà issues d’une clôture pour cet exercice" icon={<CheckCircle2 size={19} />}>
            {payouts.length === 0 ? (
              <EmptyState icon={<FileSpreadsheet size={24} />} title="Pas encore de clôture" description="Le tableau de répartition enregistré apparaîtra ici après la clôture." />
            ) : (
              <div className="table-responsive">
                <table className="data-table data-table--striped">
                  <thead><tr><th>Code</th><th>Membre</th><th className="text-right">Capital</th><th className="text-right">Dividende</th><th className="text-right">Dette</th><th className="text-right">Net</th></tr></thead>
                  <tbody>
                    {payouts.map((payout) => (
                      <tr key={payout.id}>
                        <td>{payout.memberCode}</td><td>{payout.fullName}</td>
                        <td className="text-right">{formatCDF(payout.capital)}</td>
                        <td className="text-right">{formatCDF(payout.dividend)}</td>
                        <td className="text-right">{formatCDF(payout.debtDeducted)}</td>
                        <td className="text-right"><strong>{formatCDF(payout.net)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      <Modal
        open={confirmResetFinancials}
        onClose={() => setConfirmResetFinancials(false)}
        title="Vider les cotisations et dettes"
        size="sm"
        footer={<><button className="btn btn--ghost" onClick={() => setConfirmResetFinancials(false)}>Annuler</button><button className="btn btn--danger" onClick={() => void resetFinancials()} disabled={resettingFinancials}>{resettingFinancials ? 'Remise à zéro…' : 'Vider à zéro'}</button></>}
      >
        <Alert variant="warning" title="Action sensible">
          Toutes les cotisations, dettes, contributions en attente et écritures financières de l’exercice actif seront supprimées pour tous les membres. Les comptes membres sont conservés. Utilisez cette action avant de sauvegarder/clôturer un exercice si vous voulez repartir à zéro.
        </Alert>
        {preview && <div className="confirm-summary"><span>{preview.cycle.name}</span><strong>{preview.totals.members} membre(s)</strong><small>cotisations et dettes remises à zéro</small></div>}
      </Modal>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirmer la clôture de l’exercice"
        size="sm"
        footer={<><button className="btn btn--ghost" onClick={() => setConfirmOpen(false)}>Annuler</button><button className="btn btn--danger" onClick={() => void closeCycle()} disabled={submitting}>{submitting ? 'Clôture en cours…' : 'Clôturer définitivement'}</button></>}
      >
        <Alert variant="warning" title="Opération irréversible">
          La clôture gèle les cotisations, déduit les dettes, enregistre les parts finales pour {preview?.totals.members || 0} membres et crée automatiquement l’exercice suivant.
        </Alert>
        {preview && <div className="confirm-summary"><span>{preview.cycle.name}</span><strong>{formatCDF(preview.totals.totalPayout)}</strong><small>à répartir au prorata de l’épargne</small></div>}
      </Modal>
    </div>
  );
}
