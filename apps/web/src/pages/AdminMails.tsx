import { Bell, Mail, RefreshCw, Send, ShieldAlert, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { StatCard } from '../components/StatCard';
import { Alert, useToast } from '../components/Toast';
import type { BroadcastMailResult, EmailOutbox, MailSendResult, MailsSummary } from '../types';
import { formatDateTime } from '../utils/format';

const STATUS_BADGES: Record<EmailOutbox['status'], { label: string; tone: 'success' | 'warning' | 'danger' | 'info' }> = {
  PENDING: { label: 'En attente', tone: 'warning' },
  SENT: { label: 'Envoyé', tone: 'success' },
  FAILED: { label: 'Échec', tone: 'danger' },
};

export function AdminMails() {
  const { success, error: toastError } = useToast();
  const [summary, setSummary] = useState<MailsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [broadcasting, setBroadcasting] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSummary(await api.get<MailsSummary>('/api/admin/mails'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const broadcast = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBroadcasting(true);
    try {
      const result = await api.post<BroadcastMailResult>('/api/admin/mails/broadcast', {
        subject: subject.trim() || undefined,
        body: body.trim() || undefined,
      });
      setSubject('');
      setBody('');
      success(`${result.sent} mail(s) diffusé(s) vers les membres actifs.`);
      await load();
    } catch (err) {
      const message = errorMessage(err);
      setError(message);
      toastError(message);
    } finally {
      setBroadcasting(false);
    }
  };

  const resend = async (id: string) => {
    setSendingId(id);
    try {
      const result = await api.post<MailSendResult>(`/api/admin/mails/${id}/send`);
      if (result.sent) success('Mail envoyé avec succès.');
      else toastError(result.error || 'Échec de l’envoi.');
    } catch (err) {
      toastError(errorMessage(err));
    } finally {
      setSendingId(null);
      await load();
    }
  };

  if (loading) {
    return <div className="loading-state"><div className="skeleton skeleton--hero" /><div className="skeleton-grid">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton skeleton--stat" />)}</div><p>Chargement des mails…</p></div>;
  }
  if (error && !summary) {
    return <Alert variant="error" title="Chargement impossible">{error}</Alert>;
  }
  if (!summary) return null;

  const mails = summary.mails;

  return (
    <div className="page-stack">
      {error && <Alert variant="warning">{error}</Alert>}

      <section className="hero-card hero-card--admin">
        <div className="hero-card__content">
          <span className="hero-card__eyebrow"><Mail size={15} /> Outbox ECOFORCE</span>
          <h2>Diffusion de mails 📬</h2>
          <p>
            Mails adressés aux membres de la mutalité, historique d’envoi et édition manuelle des messages.
            <br />{mails.length === 0 ? 'Aucun mail pour l’instant.' : `${mails.length} mail(s) enregistré(s).`}
          </p>
        </div>
        <div className="hero-card__meta">
          <span><TrendingUp size={15} /> En attente : {summary.pending}</span>
          <span><Send size={15} /> Envoyés : {summary.sent}</span>
          <span><Bell size={15} /> Échecs : {summary.failed}</span>
        </div>
      </section>

      <div className="stats-grid">
        <StatCard label="En attente" value={summary.pending} icon={<Mail size={20} />} tone="amber" />
        <StatCard label="Envoyés" value={summary.sent} icon={<Send size={20} />} tone="green" />
        <StatCard label="Échecs" value={summary.failed} icon={<ShieldAlert size={20} />} tone={summary.failed > 0 ? 'rose' : 'slate'} />
        <StatCard label="Total" value={summary.total} icon={<Mail size={20} />} tone="blue" />
      </div>

      <Card title="Diffusion à tous les membres" subtitle="Vos membres actifs reçoivent ce mail par outbox et (si configuré) par SMTP" icon={<Mail size={19} />}>
        <form onSubmit={broadcast} className="form-stack">
          <div className="form-row">
            <label className="field"><span>Objet</span><input type="text" maxLength={120} value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Ex. :news de la mutalité" /></label>
            <label className="field"><span>Corps du message (optionnel)</span><textarea value={body} onChange={(event) => setBody(event.target.value)} placeholder="Message personnalisé affiché aux membres" rows={3} /></label>
          </div>
          <button className="btn btn--primary" type="submit" disabled={broadcasting}><Send size={15} /> Diffuser le mail</button>
        </form>
      </Card>

      <Card
        title="Historique des mails"
        subtitle="Mails produits par le système (cotisations, dettes, paiement, clôture, reminders)"
        icon={<Mail size={19} />}
        actions={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Actualiser</button>}
      >
        {mails.length === 0 ? (
          <EmptyState icon={<Mail size={26} />} title="Aucun mail" description="Les mails de l’application seront ici dès que des événements surviendront (cotisation, dette, paiement validé, clôture…)." />
        ) : (
          <div className="table-responsive">
            <table className="data-table data-table--striped">
              <thead>
                <tr><th>Destinataire</th><th>Objet</th><th>Statut</th><th>Date d’enregistrement</th><th>Statut/erreur</th><th /></tr>
              </thead>
              <tbody>
                {mails.map((mail) => (
                  <tr key={mail.id}>
                    <td>
                      <strong>{mail.recipientPhone}</strong>
                      <small className="table-sub">{mail.recipientEmail || 'pas d’e-mail'}</small>
                    </td>
                    <td>{mail.subject}</td>
                    <td><span className={`badge badge--${STATUS_BADGES[mail.status].tone}`}>{STATUS_BADGES[mail.status].label}</span></td>
                    <td className="muted nowrap">{formatDateTime(mail.createdAt)}</td>
                    <td className="muted">{mail.error || (mail.sentAt ? `Envoyé le ${formatDateTime(mail.sentAt)}` : '')}</td>
                    <td><button type="button" className="btn btn--ghost btn--sm" disabled={sendingId === mail.id} onClick={() => void resend(mail.id)}><Send size={14} /> Renvoyer</button></td>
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
