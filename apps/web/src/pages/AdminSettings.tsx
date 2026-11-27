import { Euro, ShieldAlert, ShieldCheck, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { Modal } from '../components/Modal';
import { StatCard } from '../components/StatCard';
import { Alert, useToast } from '../components/Toast';
import type { AdminSettings, ResetDatabaseResult } from '../types';
import { formatCDF } from '../utils/format';

export function AdminSettings() {
  const { success, error: toastError } = useToast();
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [ratePercent, setRatePercent] = useState(0);
  const [monthlySavings, setMonthlySavings] = useState(0);
  const [monthlySocial, setMonthlySocial] = useState(0);
  const [applyMonthlyToAllMembers, setApplyMonthlyToAllMembers] = useState(false);
  const [maintenance404, setMaintenance404] = useState(false);
  const [reseedDemo, setReseemDemo] = useState(true);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.get<AdminSettings>('/api/admin/settings');
      setSettings(data);
      setRatePercent(data.interestRatePercent);
      setMonthlySavings(data.monthlySavings);
      setMonthlySocial(data.monthlySocial);
      setMaintenance404(data.maintenance404);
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
    setSaving(true);
    setError('');
    try {
      const data = await api.patch<AdminSettings>('/api/admin/settings', {
        interestRatePercent: ratePercent,
        maintenance404,
        monthlySavings,
        monthlySocial,
        applyMonthlyToAllMembers,
      });
      setSettings(data);
      setRatePercent(data.interestRatePercent);
      setMonthlySavings(data.monthlySavings);
      setMonthlySocial(data.monthlySocial);
      setMaintenance404(data.maintenance404);
      setApplyMonthlyToAllMembers(false);
      success(applyMonthlyToAllMembers ? 'Montants standards enregistrés et appliqués à tous les membres.' : 'Paramètres mis à jour.');
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toastError(message);
    } finally {
      setSaving(false);
    }
  };

  const resetDatabase = async () => {
    setResetting(true);
    setResetOpen(false);
    try {
      const result = await api.post<ResetDatabaseResult>('/api/admin/database/reset', { reseedDemo: reseedDemo });
      if (result.reseedDemo) success('Base vidée et données de démonstration recréées (cycle + membres + événements).');
      else success('Base de données complètement vidée.');
    } catch (err) {
      toastError(errorMessage(err));
    } finally {
      setResetting(false);
    }
  };

  if (loading) {
    return <div className="loading-state"><div className="skeleton skeleton--hero" /><p>Chargement des paramètres…</p></div>;
  }
  if (error && !settings) {
    return <Alert variant="error" title="Chargement impossible">{error}</Alert>;
  }
  if (!settings) return null;

  return (
    <div className="page-stack">
      <section className="hero-card hero-card--admin">
        <div className="hero-card__content">
          <span className="hero-card__eyebrow"><Euro size={15} /> Taux d’intérêt · Exercice {settings.cycleName}</span>
          <h2>Paramètres globaux</h2>
          <p>Modifiez le taux d’intérêt appliqué aux dettes actives, les cotisations mensuelles standard (épargne et social) et activez le mode 404.</p>
        </div>
        <div className="hero-card__meta">
          <span><ShieldAlert size={15} /> Mode 404 : {maintenance404 ? 'ACTIVÉ' : 'désactivé'}</span>
          <span><Wallet size={15} /> Exercice actif</span>
        </div>
      </section>

      <div className="stats-grid">
        <StatCard label="Taux d’intérêt" value={`${ratePercent} %`} hint="Par mois, appliqué aux dettes actives" icon={<Euro size={20} />} tone="blue" />
        <StatCard label="Épargne mensuelle" value={formatCDF(monthlySavings)} hint="Montant standard par membre" icon={<Wallet size={20} />} tone="green" />
        <StatCard label="Fonds social" value={formatCDF(monthlySocial)} hint="Montant standard par membre" icon={<Wallet size={20} />} tone="green" />
        <StatCard label="Mode 404" value={maintenance404 ? 'Activé' : 'Désactivé'} hint={maintenance404 ? 'Toutes les API renvoient 404' : 'Application normale'} icon={<ShieldAlert size={20} />} tone={maintenance404 ? 'rose' : 'green'} />
      </div>

      {error && <Alert variant="warning">{error}</Alert>}

      <form onSubmit={submit} className="form-stack form-stack--wide">
        <div className="card">
          <div className="card__header"><span><ShieldCheck size={19} /> Taux d’intérêt mensuel</span></div>
          <div className="card__body">
            <label className="field">
              <span>Taux appliqué au mois en cours</span>
              <input
                type="number"
                min="0"
                max="50"
                step="0.1"
                value={ratePercent}
                onChange={(event) => setRatePercent(Number(event.target.value))}
                required
              />
            </label>
            <p className="hint-text">
              Intérêt comptabilisé chaque mois sur le solde de chaque dette active ({formatCDF(0)}). Modifiez-le si la situation du marché impose un changement.
            </p>
          </div>
        </div>

        <Card title="Cotisation mensuelle standard" subtitle="Montants par défaut pour l’épargne et le fonds social" icon={<Wallet size={19} />}>
          <div className="form-row">
            <label className="field">
              <span>Épargne mensuelle (FC)</span>
              <input
                type="number"
                min="0.01"
                step="0.01"
                value={monthlySavings || ''}
                onChange={(event) => setMonthlySavings(Number(event.target.value))}
                required
              />
            </label>
            <label className="field">
              <span>Fonds social mensuel (FC)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={monthlySocial || ''}
                onChange={(event) => setMonthlySocial(Number(event.target.value))}
              />
            </label>
          </div>
          <p className="hint-text">
            Ces montants préremplissent la création d’un membre : {formatCDF(monthlySavings)} d’épargne et {formatCDF(monthlySocial)} de fonds social par mois.
          </p>
          <label className="checkbox-field">
            <input type="checkbox" checked={applyMonthlyToAllMembers} onChange={(event) => setApplyMonthlyToAllMembers(event.target.checked)} />
            <span>Appliquer ces montants à tous les membres existants</span>
          </label>
          {applyMonthlyToAllMembers && (
            <Alert variant="warning" title="Remplacement global">
              Les cotisations mensuelles (épargne et fonds social) de tous les membres seront remplacées par ces montants.
            </Alert>
          )}
        </Card>

        <Card title="Mode 404" subtitle="Tout le site affiche une page 404" icon={<ShieldAlert size={19} />}>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '4px 0' }}>
            <input
              id="maintenance-404"
              type="checkbox"
              checked={maintenance404}
              onChange={(event) => setMaintenance404(event.target.checked)}
            />
            <span>Activer le mode 404</span>
          </label>
          <Alert variant="warning" title="Attention">
            En mode 404, les membres et l’administration ne peuvent plus accéder aux données de l’application via leurs navigateurs (API bloquées). Vous pouvez toujours désactiver le mode ici si vous y avez accès.
          </Alert>
        </Card>

        <Card title="Base de données" subtitle="Vider l’historique pour recommencer à zéro (cycle, membres, cotisations, dettes, réclamations, audit)" icon={<Wallet size={19} />}>
          <Alert variant="warning" title="À confirmer">
            Vider la base efface l’ensemble des données de l’exercice actuel et historique. Activez l’option « Recréer les données de démonstration » pour obtenir un cycle nouveau avec les membres de test.
          </Alert>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: '4px 0', fontWeight: 700, fontSize: '0.8rem' }}>
            <input type="checkbox" checked={reseedDemo} onChange={(event) => setReseemDemo(event.target.checked)} />
            <span>Recréer les données de démonstration</span>
          </label>
          <button type="button" className="btn btn--danger" onClick={() => setResetOpen(true)} disabled={resetting}>Vider la base</button>
        </Card>

        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Enregistrement…' : 'Enregistrer les paramètres'}
        </button>
      </form>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Vider la base de données"
        footer={<>
          <button type="button" className="btn btn--ghost" onClick={() => setResetOpen(false)}>Annuler</button>
          <button type="button" className="btn btn--primary" onClick={() => void resetDatabase()} disabled={resetting}>{resetting ? 'Effacement…' : 'Vider la base'}</button>
        </>}
      >
        <Alert variant="error" title="Action irréversible">
          La base de données sera complètement vidée{reseedDemo ? ' puis refaite avec les données de démonstration' : ''}.
          Les membres, cotisations, dettes, réclamations et historiques seront supprimés.
        </Alert>
      </Modal>
    </div>
  );
}
