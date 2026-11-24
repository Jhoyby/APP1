import { Banknote, CalendarClock, CirclePlus, Coins, Download, RefreshCw, RotateCcw, Sparkles, Wallet } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { Alert, useToast } from '../components/Toast';
import type { AdminDebt, AdminMemberDetails, ApplyInterestResponse, ContributionPayload, DebtPayload, FundType, RepayResponse } from '../types';
import { formatDate, formatCDF } from '../utils/format';

type Tab = 'contribution' | 'debt' | 'repay' | 'debts';

const TABS: Array<{ id: Tab; label: string; icon: typeof Coins }> = [
  { id: 'contribution', label: 'Cotisation', icon: Coins },
  { id: 'debt', label: 'Octroyer un prêt', icon: Banknote },
  { id: 'repay', label: 'Remboursement', icon: RotateCcw },
  { id: 'debts', label: 'Dettes en cours', icon: Wallet },
];

export function AdminFinance() {
  const { success, error: toastError } = useToast();
  const [tab, setTab] = useState<Tab>('contribution');
  const [members, setMembers] = useState<AdminMemberDetails[]>([]);
  const [debts, setDebts] = useState<AdminDebt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const [memberId, setMemberId] = useState('');
  const [monthNumber, setMonthNumber] = useState(1);
  const [amount, setAmount] = useState('');
  const [fundType, setFundType] = useState<FundType>('SAVINGS');
  const [paymentDate, setPaymentDate] = useState('');
  const [requireAcceptance, setRequireAcceptance] = useState(false);
  const [principal, setPrincipal] = useState('');
  const [repayDebtId, setRepayDebtId] = useState('');
  const [repayAmount, setRepayAmount] = useState('');
  const [interestOpen, setInterestOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [memberList, debtList] = await Promise.all([
        api.get<AdminMemberDetails[]>('/api/admin/members/details'),
        api.get<AdminDebt[]>('/api/admin/debts'),
      ]);
      setMembers(memberList);
      setDebts(debtList);
      setMemberId((current) => current || memberList[0]?.id || '');
      setRepayDebtId((current) => current || debtList.find((debt) => debt.status === 'ACTIVE')?.id || '');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedRepayDebt = useMemo(() => debts.find((debt) => debt.id === repayDebtId), [debts, repayDebtId]);
  const activeDebts = debts.filter((debt) => debt.status === 'ACTIVE');

  const submitContribution = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const payload: ContributionPayload = {
        memberId,
        monthNumber: Number(monthNumber),
        amount: Number(amount),
        fundType,
        requireAcceptance,
        ...(paymentDate ? { paymentDate: new Date(`${paymentDate}T12:00:00`).toISOString() } : {}),
      };
      await api.post('/api/admin/contributions', payload);
      success(requireAcceptance ? 'Cotisation enregistrée. Le membre doit maintenant valider le paiement.' : 'Cotisation enregistrée dans le grand livre.');
      setAmount('');
      setRequireAcceptance(false);
      await load();
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toastError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const submitDebt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const payload: DebtPayload = { memberId, principal: Number(principal) };
      await api.post('/api/admin/debts', payload);
      success('Prêt octroyé. Les intérêts composés s’appliqueront chaque mois.');
      setPrincipal('');
      await load();
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toastError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const submitRepay = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const result = await api.post<RepayResponse>(`/api/admin/debts/${encodeURIComponent(repayDebtId)}/repay`, { amount: Number(repayAmount) });
      success(`Remboursement de ${formatCDF(result.repaid)} enregistré. Solde restant : ${formatCDF(result.remaining)}.`);
      setRepayAmount('');
      await load();
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toastError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const applyInterest = async () => {
    setSubmitting(true);
    try {
      const result = await api.post<ApplyInterestResponse>('/api/admin/cycle/apply-interest', {});
      success(`${result.applied} dette(s) capitalisée(s) pour la période ${result.period}. Intérêts : ${formatCDF(result.interestTotal)}.`);
      setInterestOpen(false);
      await load();
    } catch (err) {
      toastError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const sendReminders = async () => {
    setSubmitting(true);
    try {
      const result = await api.post<{ created: number }>('/api/admin/cycle/reminders', {});
      success(result.created ? `${result.created} rappel(s) généré(s) pour les membres.` : 'Aucun rappel à générer pour le moment.');
    } catch (err) {
      toastError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const exportContributionsCsv = async () => {
    await api.download('/api/admin/cycle/contributions/csv', 'ecoforce-cotisations.csv');
    success('Cotisations exportées en CSV.');
  };

  const memberSelect = (
    <label className="field">
      <span>Membre</span>
      <select value={memberId} onChange={(event) => setMemberId(event.target.value)} required>
        <option value="">Sélectionner un membre…</option>
        {members.map((member) => <option key={member.id} value={member.id}>{member.memberCode} — {member.fullName}</option>)}
      </select>
    </label>
  );

  return (
    <div className="page-stack">
      {error && <Alert variant="error" title="Chargement impossible" action={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Réessayer</button>}>{error}</Alert>}

      <div className="action-bar">
        <div className="action-bar__info">
          <CalendarClock size={20} />
          <div><strong>{debts.length} dette(s) au total · {activeDebts.length} active(s)</strong><small>Les intérêts composés de 10 % sont appliqués chaque mois.</small></div>
        </div>
        <div className="action-bar__buttons">
          <button className="btn btn--ghost btn--sm" onClick={() => void sendReminders()} disabled={submitting}><Sparkles size={15} /> Générer les rappels J-5</button>
          <button className="btn btn--primary btn--sm" onClick={() => setInterestOpen(true)}><CirclePlus size={15} /> Déclencher les intérêts</button>
        </div>
      </div>

      <Card
        title="Opérations financières"
        subtitle="Enregistrez chaque mouvement dans le grand livre"
        icon={<Wallet size={19} />}
        actions={<button className="btn btn--ghost btn--sm" onClick={exportContributionsCsv}><Download size={16} /> Exporter CSV des cotisations</button>}
      >
        <div className="tabs" role="tablist">
          {TABS.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={`tab ${tab === item.id ? 'is-active' : ''}`} onClick={() => { setTab(item.id); setFormError(''); }}>
              <item.icon size={16} /> {item.label}
            </button>
          ))}
        </div>

        {formError && <Alert variant="error">{formError}</Alert>}

        {tab === 'contribution' && (
          <form onSubmit={submitContribution} className="form-stack form-stack--wide">
            {memberSelect}
            <div className="form-row form-row--three">
              <label className="field"><span>Mois (1–12)</span><input type="number" min="1" max="12" value={monthNumber} onChange={(e) => setMonthNumber(Number(e.target.value))} required /></label>
              <label className="field"><span>Montant (FC)</span><input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" required /></label>
              <label className="field"><span>Fonds</span><select value={fundType} onChange={(e) => setFundType(e.target.value as FundType)}><option value="SAVINGS">Épargne</option><option value="SOCIAL">Fonds social</option></select></label>
            </div>
            <label className="field"><span>Date de paiement (optionnelle)</span><input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} /></label>
            <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: '4px 0', fontWeight: 700, fontSize: '0.8rem' }}>
              <input type="checkbox" checked={requireAcceptance} onChange={(e) => setRequireAcceptance(e.target.checked)} />
              <span>Nécessiter la validation du membre (paiement à valider)</span>
            </label>
            <button className="btn btn--primary" type="submit" disabled={submitting || !memberId}>{submitting ? 'Enregistrement…' : 'Enregistrer la cotisation'}</button>
          </form>
        )}

        {tab === 'debt' && (
          <form onSubmit={submitDebt} className="form-stack form-stack--wide">
            {memberSelect}
            <label className="field"><span>Montant du prêt (FC)</span><input type="number" min="0.01" step="0.01" value={principal} onChange={(e) => setPrincipal(e.target.value)} placeholder="Ex. 250.00" required /></label>
            <Alert variant="info">Une dette non remboursée augmente de 10 % chaque mois (intérêts composés) et sera déduite de la part finale à la clôture.</Alert>
            <button className="btn btn--primary" type="submit" disabled={submitting || !memberId}>{submitting ? 'Octroi en cours…' : 'Octroyer le prêt'}</button>
          </form>
        )}

        {tab === 'repay' && (
          <form onSubmit={submitRepay} className="form-stack form-stack--wide">
            <label className="field">
              <span>Dette à rembourser</span>
              <select value={repayDebtId} onChange={(e) => { setRepayDebtId(e.target.value); setRepayAmount(''); }} required>
                <option value="">Sélectionner une dette active…</option>
                {activeDebts.map((debt) => <option key={debt.id} value={debt.id}>{debt.memberCode} · {debt.memberName} — {formatCDF(debt.balance)}</option>)}
              </select>
            </label>
            <label className="field"><span>Montant du remboursement (FC)</span><input type="number" min="0.01" step="0.01" max={selectedRepayDebt?.balance} value={repayAmount} onChange={(e) => setRepayAmount(e.target.value)} required /></label>
            {selectedRepayDebt && (
              <div className="inline-summary">
                <span>Solde dû : <strong>{formatCDF(selectedRepayDebt.balance)}</strong></span>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setRepayAmount(String(selectedRepayDebt.balance))}>Tout solder</button>
              </div>
            )}
            <button className="btn btn--primary" type="submit" disabled={submitting || !repayDebtId}>{submitting ? 'Enregistrement…' : 'Enregistrer le remboursement'}</button>
          </form>
        )}

        {tab === 'debts' && (
          loading ? <div className="loading-state loading-state--inline"><div className="skeleton skeleton--wide" /><p>Chargement des dettes…</p></div>
            : debts.length === 0 ? <EmptyState icon={<Wallet size={26} />} title="Aucune dette" description="Les prêts octroyés apparaîtront ici avec leur projection du mois suivant." />
              : (
                <div className="table-responsive">
                  <table className="data-table data-table--striped">
                    <thead><tr><th>Membre</th><th className="text-right">Principal</th><th className="text-right">Solde</th><th className="text-right">Intérêts</th><th className="text-right">Mois prochain</th><th>Statut</th></tr></thead>
                    <tbody>
                      {debts.map((debt) => (
                        <tr key={debt.id}>
                          <td><strong>{debt.memberName}</strong><small className="table-sub">{debt.memberCode} · {formatDate(debt.createdAt)}</small></td>
                          <td className="text-right">{formatCDF(debt.initialPrincipal)}</td>
                          <td className="text-right"><strong>{formatCDF(debt.balance)}</strong></td>
                          <td className="text-right text-rose">{formatCDF(debt.accruedInterest)}</td>
                          <td className="text-right">{debt.status === 'ACTIVE' ? formatCDF(debt.nextMonthAmount) : '—'}</td>
                          <td><span className={`badge badge--${debt.status === 'ACTIVE' ? 'warning' : 'neutral'}`}>{debt.status === 'ACTIVE' ? 'Active' : debt.status === 'PAID_OFF' ? 'Soldée' : 'Déduite'}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
        )}
      </Card>

      <Modal
        open={interestOpen}
        onClose={() => setInterestOpen(false)}
        title="Appliquer les intérêts composés"
        size="sm"
        footer={<><button className="btn btn--ghost" onClick={() => setInterestOpen(false)}>Annuler</button><button className="btn btn--primary" onClick={() => void applyInterest()} disabled={submitting}>{submitting ? 'Application…' : 'Confirmer'}</button></>}
      >
        <Alert variant="warning" title="Opération sensible">
          Cette action ajoute 10 % au solde de chaque dette active de l’exercice. Elle est idempotente pour la période en cours et tracée dans le journal d’audit.
        </Alert>
      </Modal>
    </div>
  );
}
