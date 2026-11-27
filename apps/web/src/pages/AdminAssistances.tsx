import { HandHeart, Plus, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { Alert, useToast } from '../components/Toast';
import type { AdminMemberDetails, AssistancesResponse } from '../types';
import { formatCDF, formatDateTime } from '../utils/format';

const TYPES = [
  { value: 'MARIAGE', label: 'Mariage' },
  { value: 'MALADE', label: 'Malade' },
  { value: 'DECES', label: 'Décès' },
] as const;

type AssistanceType = (typeof TYPES)[number]['value'];

export function AdminAssistances() {
  const { success, error: toastError } = useToast();
  const [data, setData] = useState<AssistancesResponse | null>(null);
  const [members, setMembers] = useState<AdminMemberDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState<{ memberId: string; type: AssistanceType; amount: string; note: string }>({
    memberId: '',
    type: 'MALADE',
    amount: '',
    note: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [assistances, memberRows] = await Promise.all([
        api.get<AssistancesResponse>('/api/admin/assistances'),
        api.get<AdminMemberDetails[]>('/api/admin/members/details'),
      ]);
      setData(assistances);
      setMembers(memberRows.filter((m) => m.isActive));
      setForm((f) => ({ ...f, memberId: f.memberId || memberRows[0]?.id || '' }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/api/admin/assistances', {
        memberId: form.memberId,
        type: form.type,
        amount: Number(form.amount),
        note: form.note.trim() || undefined,
      });
      setOpen(false);
      setForm((f) => ({ ...f, amount: '', note: '' }));
      success('Assistance enregistrée.');
      await load();
    } catch (err) {
      toastError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-stack">
      {error && <Alert variant="error" title="Chargement impossible" action={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Réessayer</button>}>{error}</Alert>}

      <div className="stats-grid">
        <StatCard label="Total assistances" value={formatCDF(data?.total || 0)} icon={<HandHeart size={19} />} tone="rose" />
        <StatCard label="Mariage" value={formatCDF(data?.byType.MARIAGE || 0)} icon={<HandHeart size={19} />} tone="amber" />
        <StatCard label="Malade" value={formatCDF(data?.byType.MALADE || 0)} icon={<HandHeart size={19} />} tone="blue" />
        <StatCard label="Décès" value={formatCDF(data?.byType.DECES || 0)} icon={<HandHeart size={19} />} tone="slate" />
      </div>

      <Card
        title="Assistances sociales"
        subtitle="Le fonds social sert à assister les membres (mariage, maladie, décès)"
        icon={<HandHeart size={19} />}
        actions={<><button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Actualiser</button><button className="btn btn--primary btn--sm" onClick={() => setOpen(true)} disabled={members.length === 0}><Plus size={15} /> Nouvelle assistance</button></>}
      >
        {loading ? (
          <div className="loading-state loading-state--inline"><p>Chargement…</p></div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState icon={<HandHeart size={26} />} title="Aucune assistance enregistrée" description="Enregistrez une assistance lorsqu’un membre bénéficie du fonds social." />
        ) : (
          <div className="table-responsive">
            <table className="data-table data-table--striped">
              <thead><tr><th>Date</th><th>Membre</th><th>Type</th><th className="text-right">Montant</th><th>Note</th></tr></thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="muted">{formatDateTime(item.createdAt)}</td>
                    <td><strong>{item.fullName}</strong><small className="table-sub">{item.memberCode}</small></td>
                    <td><span className="badge badge--info">{TYPES.find((t) => t.value === item.type)?.label || item.type}</span></td>
                    <td className="text-right"><strong>{formatCDF(item.amount)}</strong></td>
                    <td className="muted">{item.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Nouvelle assistance" subtitle="Enregistrer une assistance du fonds social" footer={<><button className="btn btn--ghost" onClick={() => setOpen(false)}>Annuler</button><button className="btn btn--primary" form="assistance-form" type="submit" disabled={submitting}>{submitting ? 'Enregistrement…' : 'Enregistrer'}</button></>}>
        <form id="assistance-form" className="form-stack" onSubmit={submit}>
          <label className="field"><span>Membre</span><select value={form.memberId} onChange={(e) => setForm({ ...form, memberId: e.target.value })} required>{members.map((m) => <option key={m.id} value={m.id}>{m.memberCode} — {m.fullName}</option>)}</select></label>
          <label className="field"><span>Type d’assistance</span><select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as AssistanceType })}>{TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
          <label className="field"><span>Montant (FC)</span><input type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} required /></label>
          <label className="field"><span>Note (optionnel)</span><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Détail ou référence" /></label>
        </form>
      </Modal>
    </div>
  );
}
