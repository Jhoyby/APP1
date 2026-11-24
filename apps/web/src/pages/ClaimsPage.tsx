import { CheckCircle2, ImagePlus, MessageSquareText, Paperclip, Plus, RefreshCw, Send, X } from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { API_BASE, api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { Alert, useToast } from '../components/Toast';
import type { Claim, ClaimCategory } from '../types';
import { CLAIM_CATEGORY_LABELS, CLAIM_STATUS_LABELS, formatDate, formatDateTime, statusTone } from '../utils/format';

const CATEGORIES: Array<{ value: ClaimCategory; label: string }> = [
  { value: 'MISSING_CONTRIBUTION', label: 'Cotisation non enregistrée' },
  { value: 'DEBT_CALCULATION', label: 'Calcul de dette contesté' },
  { value: 'OTHER', label: 'Autre' },
];

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

const proofUrl = (url: string) => (url.startsWith('data:') || url.startsWith('http') ? url : `${API_BASE}${url}`);

export function ClaimsPage() {
  const { success, error: toastError } = useToast();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [category, setCategory] = useState<ClaimCategory>('MISSING_CONTRIBUTION');
  const [description, setDescription] = useState('');
  const [proofImage, setProofImage] = useState<string | undefined>();
  const [proofName, setProofName] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setClaims(await api.get<Claim[]>('/api/member/claims'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setFormError('');
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFormError('Veuillez sélectionner une image.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFormError('L’image est trop volumineuse (4 Mo maximum).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProofImage(reader.result);
        setProofName(file.name);
      }
    };
    reader.onerror = () => setFormError('Impossible de lire cette image.');
    reader.readAsDataURL(file);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    if (description.trim().length < 5) {
      setFormError('Veuillez décrire votre réclamation (5 caractères minimum).');
      return;
    }
    setSubmitting(true);
    try {
      const created = await api.post<Claim>('/api/member/claims', {
        category,
        description: description.trim(),
        ...(proofImage ? { proofImage } : {}),
      });
      setClaims((current) => [created, ...current]);
      setDescription('');
      setProofImage(undefined);
      setProofName('');
      success('Réclamation envoyée. L’administration va l’examiner.');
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
      <div className="two-column two-column--form">
        <Card title="Faire une réclamation" subtitle="Décrivez le problème et joignez une preuve si possible" icon={<Plus size={19} />}>
          {formError && <Alert variant="error">{formError}</Alert>}
          <form onSubmit={submit} className="form-stack">
            <label className="field">
              <span>Catégorie</span>
              <select value={category} onChange={(event) => setCategory(event.target.value as ClaimCategory)}>
                {CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Description</span>
              <textarea
                rows={5}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Ex. J'ai versé ma cotisation du mois 4 en espèces mais elle n'apparaît pas dans mon solde…"
              />
              <small className="field__help">{description.trim().length} caractères (5 minimum)</small>
            </label>
            <div className="field">
              <span>Preuve (photo du reçu, capture Mobile Money…)</span>
              <label className="upload-zone">
                <ImagePlus size={22} />
                <strong>{proofName || 'Choisir une image'}</strong>
                <small>PNG, JPEG ou WebP · 4 Mo maximum</small>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onFileChange} />
              </label>
              {proofImage && (
                <div className="upload-preview">
                  <img src={proofImage} alt="Aperçu de la preuve" />
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setProofImage(undefined); setProofName(''); }}><X size={14} /> Retirer</button>
                </div>
              )}
            </div>
            <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
              {submitting ? 'Envoi en cours…' : <><Send size={16} /> Envoyer la réclamation</>}
            </button>
          </form>
        </Card>

        <Card title="Mes réclamations" subtitle={`${claims.length} demande(s) enregistrée(s)`} icon={<MessageSquareText size={19} />} actions={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Actualiser</button>}>
          {error && <Alert variant="error">{error}</Alert>}
          {loading ? (
            <div className="loading-state loading-state--inline"><div className="skeleton skeleton--wide" /><p>Chargement…</p></div>
          ) : claims.length === 0 ? (
            <EmptyState icon={<MessageSquareText size={26} />} title="Aucune réclamation" description="Si vous constatez une erreur sur vos cotisations ou vos dettes, signalez-la avec le formulaire." />
          ) : (
            <div className="claim-list">
              {claims.map((claim) => (
                <article key={claim.id} className="claim-item">
                  <div className="claim-item__header">
                    <div>
                      <span className={`badge badge--${statusTone(claim.status)}`}>{CLAIM_STATUS_LABELS[claim.status] || claim.status}</span>
                      <strong>{CLAIM_CATEGORY_LABELS[claim.category] || claim.category}</strong>
                    </div>
                    <small>{formatDateTime(claim.createdAt)}</small>
                  </div>
                  <p className="claim-item__description">{claim.description}</p>
                  {claim.proofImageUrl && (
                    <button type="button" className="claim-item__proof" onClick={() => setPreview(claim.proofImageUrl)}>
                      <Paperclip size={15} /> Voir la preuve jointe
                    </button>
                  )}
                  {claim.adminResponse && (
                    <div className="claim-item__response">
                      <strong>Réponse de l’administration</strong>
                      <p>{claim.adminResponse}</p>
                    </div>
                  )}
                  {claim.resolvedAt && <small className="claim-item__resolved"><CheckCircle2 size={13} /> Traitée le {formatDate(claim.resolvedAt)}</small>}
                </article>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Modal open={!!preview} onClose={() => setPreview(null)} title="Preuve jointe" size="lg">
        {preview && <img src={proofUrl(preview)} alt="Preuve de la réclamation" className="proof-image" />}
        <p className="hint-text">Cette image est hébergée par l’API ECOFORCE sur le serveur de la mutualité.</p>
      </Modal>
    </div>
  );
}
