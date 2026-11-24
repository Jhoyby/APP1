import { Download, KeyRound, Pencil, Plus, RefreshCw, Search, ShieldCheck, Trash2, UserX } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { ProgressBar } from '../components/ProgressBar';
import { Alert, useToast } from '../components/Toast';
import type { AdminMemberDetails, CreateMemberPayload, CreateMemberResponse, UpdateMemberPayload, UpdateMemberResponse } from '../types';
import { formatDate, formatCDF } from '../utils/format';

const emptyCreate: CreateMemberPayload = { fullName: '', phone: '', monthlyCommitment: 0, socialFund: 0, initialPin: '' };

interface PinReveal {
  memberCode?: string;
  fullName?: string;
  pin: string;
  action: 'creation' | 'reset';
}

export function AdminMembers() {
  const { success, error: toastError } = useToast();
  const [members, setMembers] = useState<AdminMemberDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateMemberPayload>(emptyCreate);
  const [editMember, setEditMember] = useState<AdminMemberDetails | null>(null);
  const [editForm, setEditForm] = useState<UpdateMemberPayload>({});
  const [pinReveal, setPinReveal] = useState<PinReveal | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminMemberDetails | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMembers(await api.get<AdminMemberDetails[]>('/api/admin/members/details'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return members;
    return members.filter((member) => `${member.fullName} ${member.memberCode} ${member.phoneNumber}`.toLowerCase().includes(term));
  }, [members, search]);

  const submitDelete = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      const result = await api.delete<{ id: string; memberCode: string; fullName: string }>(`/api/admin/members/${encodeURIComponent(deleteTarget.id)}`);
      setDeleteTarget(null);
      success(`Membre ${result.memberCode} (${result.fullName}) supprimé.`);
      await load();
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toastError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const exportMembersCsv = async () => {
    await api.download('/api/admin/members/csv', 'ecoforce-membres.csv');
    success('Liste des membres exportée en CSV.');
  };

  const openCreate = () => {
    setCreateForm(emptyCreate);
    setFormError('');
    setCreateOpen(true);
  };

  const openEdit = (member: AdminMemberDetails) => {
    setEditMember(member);
    setEditForm({
      fullName: member.fullName,
      phone: member.phoneNumber,
      monthlyCommitment: member.monthlyCommitment,
      socialFund: member.socialFund,
      isActive: member.isActive,
      resetPin: false,
    });
    setFormError('');
  };

  const submitCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const payload: CreateMemberPayload = {
        fullName: createForm.fullName.trim(),
        phone: createForm.phone.trim(),
        monthlyCommitment: Number(createForm.monthlyCommitment),
        socialFund: Number(createForm.socialFund || 0),
        ...(createForm.initialPin?.trim() ? { initialPin: createForm.initialPin.trim() } : {}),
      };
      const created = await api.post<CreateMemberResponse>('/api/admin/members', payload);
      setCreateOpen(false);
      setPinReveal({ memberCode: created.memberCode, fullName: created.fullName, pin: created.initialPin, action: 'creation' });
      success(`Membre ${created.memberCode} créé avec succès.`);
      await load();
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toastError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const submitEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editMember) return;
    setFormError('');
    setSubmitting(true);
    try {
      const result = await api.patch<UpdateMemberResponse>(`/api/admin/members/${encodeURIComponent(editMember.id)}`, {
        ...editForm,
        monthlyCommitment: editForm.monthlyCommitment === undefined ? undefined : Number(editForm.monthlyCommitment),
        socialFund: editForm.socialFund === undefined ? undefined : Number(editForm.socialFund),
      });
      setEditMember(null);
      if (result.initialPin) {
        setPinReveal({ memberCode: result.memberCode, fullName: editForm.fullName, pin: result.initialPin, action: 'reset' });
      } else {
        success('Compte membre mis à jour.');
      }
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
      <Card
        title="Liste des membres"
        subtitle={`${members.length} compte(s) membre(s)`}
        icon={<ShieldCheck size={19} />}
        actions={<><button className="btn btn--primary btn--sm" onClick={openCreate}><Plus size={16} /> Nouveau membre</button>
          <button className="btn btn--ghost btn--sm" onClick={() => void exportMembersCsv()}><Download size={16} /> Exporter CSV</button></>}
      >
        {error && <Alert variant="error" title="Chargement impossible" action={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Réessayer</button>}>{error}</Alert>}
        <div className="toolbar">
          <div className="search-field"><Search size={17} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un membre, un code, un téléphone…" /></div>
          <button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Actualiser</button>
        </div>
        {loading ? (
          <div className="loading-state loading-state--inline"><div className="skeleton skeleton--wide" /><p>Chargement des membres…</p></div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<UserX size={26} />} title={search ? 'Aucun résultat' : 'Aucun membre'} description={search ? 'Essayez une autre recherche.' : 'Créez le premier compte membre pour démarrer l’exercice.'} action={!search ? <button className="btn btn--primary btn--sm" onClick={openCreate}><Plus size={15} /> Créer un membre</button> : undefined} />
        ) : (
          <div className="table-responsive">
            <table className="data-table data-table--striped">
              <thead>
                <tr><th>Membre</th><th>Téléphone</th><th className="text-right">Cotisation</th><th className="text-right">Épargne</th><th>Progression</th><th className="text-right">Dette</th><th>Statut</th><th /></tr>
              </thead>
              <tbody>
                {filtered.map((member) => (
                  <tr key={member.id}>
                    <td><strong>{member.fullName}</strong><small className="table-sub">{member.memberCode} · depuis {formatDate(member.createdAt)}</small></td>
                    <td className="muted">{member.phoneNumber}</td>
                    <td className="text-right">{formatCDF(member.monthlyCommitment)}</td>
                    <td className="text-right"><strong>{formatCDF(member.savings)}</strong></td>
                    <td className="table-progress"><ProgressBar value={(member.paidMonths / 12) * 100} size="sm" showValue={false} /><small>{member.paidMonths}/12 mois</small></td>
                    <td className="text-right">{member.debt > 0 ? <strong className="text-rose">{formatCDF(member.debt)}</strong> : <span className="muted">—</span>}</td>
                    <td><span className={`badge badge--${member.isActive ? 'success' : 'danger'}`}>{member.isActive ? 'Actif' : 'Suspendu'}</span></td>
                    <td>
                    <div className="action-cells">
                      <button className="btn btn--ghost btn--sm" onClick={() => openEdit(member)}><Pencil size={14} /> Modifier</button>
                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDeleteTarget(member)}><Trash2 size={14} /> Supprimer</button>
                    </div>
                  </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Supprimer le membre" subtitle={deleteTarget ? `${deleteTarget.fullName} (${deleteTarget.memberCode})` : ''} size="sm" dismissible={false} footer={<><button type="button" className="btn btn--ghost" onClick={() => setDeleteTarget(null)}>Annuler</button><button type="submit" form="delete-member-form" className="btn btn--primary" disabled={submitting}>{submitting ? 'Suppression…' : 'Supprimer définitivement'}</button></>}>
        {formError && <Alert variant="error">{formError}</Alert>}
        <form id="delete-member-form" onSubmit={submitDelete} className="form-stack">
          <Alert variant="warning" title="À confirmer">
            La suppression supprime : le compte, la cotisation en cours, les dettes, les réclamations, le grand livre et le journal d’audit liés à ce membre. Cette action est irréversible.
          </Alert>
          <div className="pin-reveal"><strong>{deleteTarget?.fullName}</strong><small>{deleteTarget?.memberCode} · Téléphone {deleteTarget?.phoneNumber}</small></div>
        </form>
      </Modal>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Créer un nouveau membre"
        subtitle="Un code PIN initial sera généré et affiché une seule fois."
        footer={<><button type="button" className="btn btn--ghost" onClick={() => setCreateOpen(false)}>Annuler</button><button type="submit" form="create-member-form" className="btn btn--primary" disabled={submitting}>{submitting ? 'Création…' : 'Créer le compte'}</button></>}
      >
        {formError && <Alert variant="error">{formError}</Alert>}
        <form id="create-member-form" onSubmit={submitCreate} className="form-stack">
          <label className="field"><span>Nom complet</span><input value={createForm.fullName} onChange={(e) => setCreateForm({ ...createForm, fullName: e.target.value })} placeholder="Ex. Marie Kabila" required /></label>
          <label className="field"><span>Numéro de téléphone</span><input type="tel" value={createForm.phone} onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })} placeholder="+243 970 000 000" required /></label>
          <div className="form-row">
            <label className="field"><span>Cotisation mensuelle (FC)</span><input type="number" min="0.01" step="0.01" value={createForm.monthlyCommitment || ''} onChange={(e) => setCreateForm({ ...createForm, monthlyCommitment: Number(e.target.value) })} required /></label>
            <label className="field"><span>Fonds social (FC)</span><input type="number" min="0" step="0.01" value={createForm.socialFund || ''} onChange={(e) => setCreateForm({ ...createForm, socialFund: Number(e.target.value) })} /></label>
          </div>
          <label className="field"><span>Code PIN initial (6 chiffres, optionnel)</span><input inputMode="numeric" maxLength={6} value={createForm.initialPin} onChange={(e) => setCreateForm({ ...createForm, initialPin: e.target.value.replace(/\D/g, '') })} placeholder="Laissé vide = généré automatiquement" /><small className="field__help">Le membre devra choisir un nouveau mot de passe à sa première connexion.</small></label>
        </form>
      </Modal>

      <Modal
        open={!!editMember}
        onClose={() => setEditMember(null)}
        title={editMember ? `Modifier ${editMember.fullName}` : 'Modifier le membre'}
        subtitle={editMember?.memberCode}
        footer={<><button type="button" className="btn btn--ghost" onClick={() => setEditMember(null)}>Annuler</button><button type="submit" form="edit-member-form" className="btn btn--primary" disabled={submitting}>{submitting ? 'Enregistrement…' : 'Enregistrer'}</button></>}
      >
        {formError && <Alert variant="error">{formError}</Alert>}
        <form id="edit-member-form" onSubmit={submitEdit} className="form-stack">
          <label className="field"><span>Nom complet</span><input value={editForm.fullName || ''} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} required /></label>
          <label className="field"><span>Téléphone</span><input type="tel" value={editForm.phone || ''} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} required /></label>
          <div className="form-row">
            <label className="field"><span>Cotisation mensuelle (FC)</span><input type="number" min="0.01" step="0.01" value={editForm.monthlyCommitment ?? ''} onChange={(e) => setEditForm({ ...editForm, monthlyCommitment: Number(e.target.value) })} required /></label>
            <label className="field"><span>Fonds social (FC)</span><input type="number" min="0" step="0.01" value={editForm.socialFund ?? ''} onChange={(e) => setEditForm({ ...editForm, socialFund: Number(e.target.value) })} /></label>
          </div>
          <label className="checkbox-field"><input type="checkbox" checked={!!editForm.isActive} onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })} /><span>Compte actif (décochez pour suspendre le membre)</span></label>
          <label className="checkbox-field"><input type="checkbox" checked={!!editForm.resetPin} onChange={(e) => setEditForm({ ...editForm, resetPin: e.target.checked })} /><span><KeyRound size={15} /> Réinitialiser le code PIN</span></label>
        </form>
      </Modal>

      <Modal open={!!pinReveal} onClose={() => setPinReveal(null)} title={pinReveal?.action === 'reset' ? 'Nouveau code PIN' : 'Compte membre créé'} size="sm" dismissible>
        {pinReveal && (
          <>
            <Alert variant="warning" title="À communiquer immédiatement">
              Ce code PIN ne sera plus affiché. Transmettez-le en privé au membre.
            </Alert>
            <div className="pin-reveal">
              <span>{pinReveal.memberCode} · {pinReveal.fullName}</span>
              <strong>{pinReveal.pin}</strong>
              <small>Le membre devra choisir un nouveau mot de passe lors de sa première connexion.</small>
            </div>
            <button className="btn btn--primary btn--block" onClick={() => setPinReveal(null)}>J’ai noté le code PIN</button>
          </>
        )}
      </Modal>
    </div>
  );
}
