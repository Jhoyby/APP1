import { BookOpen, History, RefreshCw, ScrollText } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Alert } from '../components/Toast';
import type { AuditEntry, LedgerEntry } from '../types';
import { AUDIT_ACTION_LABELS, formatDateTime, formatCDF, LEDGER_TYPE_LABELS } from '../utils/format';

type Tab = 'ledger' | 'audit';

export function AdminAudit() {
  const [tab, setTab] = useState<Tab>('ledger');
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ledgerRows, auditRows] = await Promise.all([
        api.get<LedgerEntry[]>('/api/admin/ledger?limit=100'),
        api.get<AuditEntry[]>('/api/admin/audit?limit=100'),
      ]);
      setLedger(ledgerRows);
      setAudit(auditRows);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = tab === 'ledger' ? ledger : audit;

  return (
    <div className="page-stack">
      <Card title="Grand livre & journal d’audit" subtitle="Traçabilité complète et horodatée des opérations" icon={<ScrollText size={19} />} actions={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Actualiser</button>}>
        {error && <Alert variant="error" title="Chargement impossible" action={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Réessayer</button>}>{error}</Alert>}
        <div className="tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'ledger'} className={`tab ${tab === 'ledger' ? 'is-active' : ''}`} onClick={() => setTab('ledger')}><BookOpen size={16} /> Grand livre ({ledger.length})</button>
          <button type="button" role="tab" aria-selected={tab === 'audit'} className={`tab ${tab === 'audit' ? 'is-active' : ''}`} onClick={() => setTab('audit')}><History size={16} /> Journal d’audit ({audit.length})</button>
        </div>

        {loading ? (
          <div className="loading-state loading-state--inline"><div className="skeleton skeleton--wide" /><p>Chargement des écritures…</p></div>
        ) : rows.length === 0 ? (
          <EmptyState icon={<ScrollText size={26} />} title="Aucune écriture" description="Les opérations et actions administrateur apparaîtront ici automatiquement." />
        ) : tab === 'ledger' ? (
          <div className="table-responsive">
            <table className="data-table data-table--striped">
              <thead><tr><th>Horodatage</th><th>Membre</th><th>Type</th><th>Description</th><th className="text-right">Montant</th><th className="text-right">Solde après</th></tr></thead>
              <tbody>
                {(ledger as LedgerEntry[]).map((entry) => (
                  <tr key={entry.id}>
                    <td className="muted nowrap">{formatDateTime(entry.createdAt)}</td>
                    <td><strong>{entry.memberName || '—'}</strong><small className="table-sub">{entry.memberCode || ''}</small></td>
                    <td><span className="badge badge--neutral">{LEDGER_TYPE_LABELS[entry.type] || entry.type.replaceAll('_', ' ')}</span></td>
                    <td className="table-description">{entry.description}</td>
                    <td className="text-right nowrap"><strong className={entry.amount >= 0 ? 'text-green' : 'text-rose'}>{formatCDF(entry.amount)}</strong></td>
                    <td className="text-right nowrap muted">{formatCDF(entry.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="data-table data-table--striped">
              <thead><tr><th>Horodatage</th><th>Action</th><th>Acteur</th><th>Cible</th><th>Détails</th></tr></thead>
              <tbody>
                {(audit as AuditEntry[]).map((entry) => (
                  <tr key={entry.id}>
                    <td className="muted nowrap">{formatDateTime(entry.createdAt)}</td>
                    <td><span className="badge badge--info">{AUDIT_ACTION_LABELS[entry.action] || entry.action.replaceAll('_', ' ')}</span></td>
                    <td>{entry.actorName || 'Système'}</td>
                    <td><strong>{entry.targetName || '—'}</strong><small className="table-sub">{entry.targetCode || ''}</small></td>
                    <td><code className="audit-details">{JSON.stringify(entry.details)}</code></td>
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
