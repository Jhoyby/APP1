import { CheckCheck, Eye, ImageIcon, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { API_BASE, api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { Alert, useToast } from '../components/Toast';
import type { Claim, ClaimStatus, FundType, ResolveClaimResponse } from '../types';
import { CLAIM_CATEGORY_LABELS, CLAIM_STATUS_LABELS, formatDateTime, statusTone } from '../utils/format';

const FILTERS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Toutes' },
  { value: 'OPEN', label: 'Ouvertes' },
  { value: 'IN_REVIEW', label: 'En cours' },
  { value: 'RESOLVED', label: 'Résolues' },
  { value: 'REJECTED', label: 'Rejetées' },
];

const proofUrl = (url: string) => (url.startsWith('data:') || url.startsWith('http') ? url : `${API_BASE}${url}`);

export function AdminClaims() {
  const { success, error: toastError } = useToast();
  const [filter, setFilter] = useState('');
  const [claims, setClaims] = useState<Claim[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Claim | null>(null);
  const [status, setStatus] = useState<ClaimStatus>('IN_REVIEW');
  const [response, setResponse] = useState('');
  const [withRegularization, setWithRegularization] = useState(false);
  const [regMonth, setRegMonth] = useState(1);
  const [regAmount, setRegAmount] = useState('');
  const [regFund, setRegFund] = useState<FundType>('SAVINGS');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [preview, setPreview] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const path = filter ? `/api/admin/claims?status=${encodeURIComponent(filter)}` : '/api/admin/claims';
      setClaims(await api.get<Claim[]>(path));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const openClaim = (claim: Claim) => {
    setSelected(claim);
    setStatus(claim.status === 'OPEN' ? 'IN_REVIEW' : claim.status);
    setResponse(claim.adminResponse || '');
    setWithRegularization(false);
    setRegMonth(1);
    setRegAmount('');
    setRegFund('SAVINGS');
    setFormError('');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    setFormError('');
    if (status === 'REJECTED' && !response.trim()) {
      setFormError('Un motif est obligatoire pour rejeter une réclamation.');
      return;
    }
    if (withRegularization && (!regAmount || Number(regAmount) <= 0)) {
      setFormError('Indiquez un montant de régularisation valide.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await api.patch<ResolveClaimResponse>(`/api/admin/claims/${encodeURIComponent(selected.id)}`, {
        status,
        adminResponse: response.trim(),
        ...(withRegularization && status === 'RESOLVED'
          ? { regularization: { month: Number(regMonth), amount: Number(regAmount), fundType: regFund } }
          : {}),
      });
      setSelected(null);
      success(result.regularization ? 'Réclamation résolue et cotisation créditée.' : 'Réclamation mise à jour.');
      await load();
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toastError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page-stack">
      <Card title="Centre de traitement" subtitle="Examinez les preuves, répondez et régularisez en un clic" icon={<ShieldCheck size={19} />} actions={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Actualiser</button>}>
        <div className="filter-pills">
          {FILTERS.map((item) => (
            <button key={item.value} type="button" className={`filter-pill ${filter === item.value ? 'is-active' : ''}`} onClick={() => setFilter(item.value)}>{item.label}</button>
          ))}
        </div>
        {error && <Alert variant="error">{error}</Alert>}
        {loading ? (
          <div className="loading-state loading-state--inline"><div className="skeleton skeleton--wide" /><p>Chargement des réclamations…</p></div>
        ) : claims.length === 0 ? (
          <EmptyState icon={<CheckCheck size={26} />} title="Aucune réclamation" description="Aucune demande ne correspond à ce filtre pour le moment." />
        ) : (
          <div className="claim-grid">
            {claims.map((claim) => (
              <article key={claim.id} className="admin-claim">
                <div className="admin-claim__head">
                  <span className={`badge badge--${statusTone(claim.status)}`}>{CLAIM_STATUS_LABELS[claim.status] || claim.status}</span>
                  <small>{formatDateTime(claim.createdAt)}</small>
                </div>
                <h3>{CLAIM_CATEGORY_LABELS[claim.category] || claim.category}</h3>
                <p className="admin-claim__member">{claim.memberName || 'Membre'} · {claim.memberCode || '—'}</p>
                <p className="admin-claim__description">{claim.description}</p>
                {claim.proofImageUrl && (
                  <button type="button" className="claim-item__proof" onClick={() => setPreview(claim.proofImageUrl)}>
                    <ImageIcon size={15} /> Voir la preuve photo
                  </button>
                )}
                {claim.adminResponse && <div className="claim-item__response"><strong>Réponse</strong><p>{claim.adminResponse}</p></div>}
                <button type="button" className="btn btn--primary btn--sm btn--block" onClick={() => openClaim(claim)}><Eye size={15} /> Traiter la demande</button>
              </article>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Traiter la réclamation"
        subtitle={selected ? `${selected.memberCode || ''} · ${CLAIM_CATEGORY_LABELS[selected.category] || selected.category}` : ''}
        size="lg"
        footer={<><button type="button" className="btn btn--ghost" onClick={() => setSelected(null)}>Annuler</button><button type="submit" form="resolve-claim-form" className="btn btn--primary" disabled={submitting}>{submitting ? 'Enregistrement…' : <><Send size={15} /> Enregistrer la décision</>}</button></>}
      >
        {selected && (
          <>
            <div className="claim-context">
              <strong>Demande du membre</strong>
              <p>{selected.description}</p>
              {selected.proofImageUrl && <img src={proofUrl(selected.proofImageUrl)} alt="Preuve de la réclamation" className="claim-context__image" onClick={() => setPreview(selected.proofImageUrl)} />}
            </div>
            {formError && <Alert variant="error">{formError}</Alert>}
            <form id="resolve-claim-form" onSubmit={submit} className="form-stack">
              <label className="field">
                <span>Nouveau statut</span>
                <select value={status} onChange={(e) => setStatus(e.target.value as ClaimStatus)}>
                  <option value="OPEN">Ouverte</option>
                  <option value="IN_REVIEW">En cours d’examen</option>
                  <option value="RESOLVED">Résolue</option>
                  <option value="REJECTED">Rejetée</option>
                </select>
              </label>
              <label className="field"><span>Réponse au membre</span><textarea rows={4} value={response} onChange={(e) => setResponse(e.target.value)} placeholder="Expliquez la décision prise…" /></label>
              {status === 'RESOLVED' && (
                <div className="regularization-box">
                  <label className="checkbox-field"><input type="checkbox" checked={withRegularization} onChange={(e) => setWithRegularization(e.target.checked)} /><span><CheckCheck size={15} /> Régularisation en un clic (créditer une cotisation)</span></label>
                  {withRegularization && (
                    <div className="form-row form-row--three">
                      <label className="field"><span>Mois</span><input type="number" min="1" max="12" value={regMonth} onChange={(e) => setRegMonth(Number(e.target.value))} /></label>
                      <label className="field"><span>Montant (FC)</span><input type="number" min="0.01" step="0.01" value={regAmount} onChange={(e) => setRegAmount(e.target.value)} /></label>
                      <label className="field"><span>Fonds</span><select value={regFund} onChange={(e) => setRegFund(e.target.value as FundType)}><option value="SAVINGS">Épargne</option><option value="SOCIAL">Fonds social</option></select></label>
                    </div>
                  )}
                </div>
              )}
            </form>
          </>
        )}
      </Modal>

      <Modal open={!!preview} onClose={() => setPreview(null)} title="Preuve photo" size="lg">
        {preview && <img src={proofUrl(preview)} alt="Preuve de la réclamation" className="proof-image" />}
      </Modal>
    </div>
  );
}
