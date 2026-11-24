import { Injectable } from '@nestjs/common';
import { connect, type Socket } from 'node:net';
import { DatabaseService, isoNow, uid } from '../database/database.service';

export type MailKind =
  | 'WELCOME'
  | 'CONTRIBUTION'
  | 'DEBT'
  | 'REMINDER_DETTE'
  | 'REMINDER_COTISATION'
  | 'PAYOUT'
  | 'BROADCAST';

export interface MailVars {
  name?: string;
  amount?: string;
  amountCents?: number;
  month?: number;
  balance?: string;
  text?: string;
  subject?: string;
  body?: string;
}

export interface EnqueueParams {
  kind: MailKind;
  recipientPhone: string;
  recipientEmail?: string | null;
  recipientName?: string;
  vars?: MailVars;
}

export interface SendResult {
  id: string;
  sent: boolean;
  error?: string;
}

export interface BroadcastParams {
  subject?: string;
  body?: string;
  includeSuspended?: boolean;
}

export interface PresentedMail {
  id: string;
  kind: string;
  recipientPhone: string;
  recipientEmail: string | null;
  subject: string;
  body: string;
  status: 'PENDING' | 'SENT' | 'FAILED';
  sentAt: string | null;
  error: string | null;
  createdAt: string;
}

const writeLine = (socket: Socket, line: string): Promise<void> =>
  new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.write(line, () => resolve());
  });

/** Lit une ligne de la réponse SMTP (codes 2xx/3xx acceptés). */
const readResponse = (socket: Socket): Promise<void> =>
  new Promise((resolve, reject) => {
    let buffer = '';
    const onData = (data: Buffer) => {
      buffer += data.toString('utf8');
      const lines = buffer.split('\r\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.length === 0) continue;
        if (/^[0-9]{3} [23]/.test(line)) {
          socket.off('data', onData);
          socket.off('error', onError);
          socket.off('close', onError);
          resolve();
          return;
        }
      }
    };
    const onError = () => {
      socket.off('data', onData);
      reject(new Error('Connexion SMTP fermée pendant la transaction'));
    };
    socket.on('data', onData);
    socket.once('error', onError);
    socket.once('close', onError);
    socket.resume();
  });

const rfc2822Date = (date: Date): string => date.toUTCString().replace(/^[A-Za-z]+, /, '');

/**
 * Petit client SMTP minimal (text/plain, AUTH LOGIN/PLAIN, sans TLS).
 * Utilisé uniquement quand SMTP_HOST est configuré ; sinon les mails restent
 * dans l’outbox avec une erreur enregistrée.
 */
async function sendViaSmtp(options: {
  host: string;
  port: number;
  user?: string;
  password?: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  timeoutMs: number;
}): Promise<void> {
  const { host, port, user, password, from, to, subject, body, timeoutMs } = options;
  const socket = await new Promise<Socket>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Délai de connexion SMTP dépassé')), timeoutMs);
    const sock = connect(port, host, () => {
      clearTimeout(timeout);
      resolve(sock);
    });
    sock.once('error', (error) => {
      clearTimeout(timeout);
      reject(new Error(`Connexion SMTP impossible : ${(error as Error).message}`));
    });
    sock.once('close', () => {
      clearTimeout(timeout);
      reject(new Error('Connexion SMTP fermée pendant la connexion'));
    });
  });

  const timeout = setTimeout(() => {
    socket.destroy();
    socket.emit('error', new Error('Délai de réponse SMTP dépassé'));
  }, timeoutMs);

  try {
    const read = () => readResponse(socket);
    await read(); // greeting 220
    await writeLine(socket, 'EHLO ecoforce.local\r\n');
    await read();
    if (user && password) {
      await writeLine(socket, 'AUTH LOGIN\r\n');
      await read();
      await writeLine(socket, `${Buffer.from(user).toString('base64')}\r\n`);
      await read();
      await writeLine(socket, `${Buffer.from(password).toString('base64')}\r\n`);
      await read();
    }
    await writeLine(socket, `MAIL FROM:<${from}>\r\n`);
    await read();
    await writeLine(socket, `RCPT TO:<${to}>\r\n`);
    await read();
    await writeLine(socket, 'DATA\r\n');
    await read();
    const message = [
      `From: ECOFORCE <${from}>`,
      `To: ${to}`,
      `Subject: ${subject}`,
      `Date: ${rfc2822Date(new Date())}`,
      `Message-ID: <${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}@ecoforce>`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=UTF-8`,
      ``,
      body,
      `\r\n.\r\n`,
    ].join('\r\n');
    await writeLine(socket, message);
    await read();
    await writeLine(socket, 'QUIT\r\n');
  } finally {
    clearTimeout(timeout);
    socket.end();
  }
}

@Injectable()
export class MailService {
  private static readonly TEMPLATES: Record<
    MailKind,
    { subject: (v: MailVars) => string; body: (v: MailVars) => string }
  > = {
    WELCOME: {
      subject: ({ name }) => `Bienvenue chez ECOFORCE, ${name || 'membre'}`,
      body: ({ name, amount, month }) =>
        `Bonjour ${name || 'membre'},\n\nNous vous confirmons l’ouverture de votre compte ECOFORCE.\nCotisation mensuelle : ${amount || '—'} FC\nExercice en cours : mois ${month ?? '—'}/12\n\nSuivez votre épargne en temps réel dans votre espace membre.`,
    },
    CONTRIBUTION: {
      subject: ({ amount, month }) => `Confirmation de cotisation : ${amount} FC — ${month ?? ''}`,
      body: ({ name, amount, month, balance }) =>
        `Bonjour ${name || 'membre'},\n\nVotre cotisation de ${amount} FC pour le mois ${month} a été enregistrée.${balance ? `\nSolde dans l’épargne : ${balance} FC.` : ''}\n\nCotisations au prorata de l’exercice en cours.`,
    },
    DEBT: {
      subject: ({ amount, balance }) => `Votre prêt : ${amount} FC (solde ${balance || '—'} FC)`,
      body: ({ name, amount, balance }) =>
        `Bonjour ${name || 'membre'},\n\nUn prêt de ${amount} FC vous a été accordé.\nSolde à rembourser : ${balance || '—'} FC.\n\nLes intérêts composés de 10 %/mois seront appliqués à chaque échéance.`,
    },
    REMINDER_DETTE: {
      subject: ({ amount, balance }) => `Relance : dette de ${amount} FC (solde ${balance || '—'} FC)`,
      body: ({ name, amount, balance }) =>
        `Bonjour ${name || 'membre'},\n\nVotre dette de ${amount} FC (solde ${balance || '—'}) n’est pas acquittée.\nSans règlement, elle augmentera de 10 % le mois prochain.\n\nAccédez à votre espace membre pour vérifier le solde.`,
    },
    REMINDER_COTISATION: {
      subject: ({ month }) => `Rappel : cotisation — mois ${month ?? ''}`,
      body: ({ name, amount, month }) =>
        `Bonjour ${name || 'membre'},\n\nRappel pour votre cotisation de ${amount || 'l’engagement mensuel'} FC au mois ${month} (exercice en cours).\n\nClôturez le mois depuis votre tableau de bord.`,
    },
    PAYOUT: {
      subject: ({ amount }) => `Résultat de l’exercice : ${amount} FC`,
      body: ({ name, amount }) =>
        `Bonjour ${name || 'membre'},\n\nVotre part finale est de ${amount} FC (capital + dividende − dette).\nVotre répartition est disponible dans l’historique de l’exercice.`,
    },
    BROADCAST: {
      subject: ({ subject }) => subject || 'ECFORCE — Actualités de la mutualité',
      body: ({ text }) =>
        `${text || 'Bonjour à tous,\n\nUne nouvelle actualité et mises à jour vous attendent dans votre espace ECOFORCE.'}\n\nÉquipe ECOFORCE`,
    },
  };

  constructor(private readonly db: DatabaseService) {}

  enqueue(params: EnqueueParams): string {
    const template = MailService.TEMPLATES[params.kind];
    const vars = params.vars || {};
    const subject = vars.subject || template.subject(vars);
    const body = vars.body || template.body(vars);
    const id = uid();
    this.db.run(
      `INSERT INTO EmailsOutbox (id, kind, recipient_phone, recipient_email, subject, body, status, sent_at, error, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', NULL, NULL, ?)`,
      [id, params.kind, params.recipientPhone, params.recipientEmail || null, subject, body, isoNow()],
    );
    return id;
  }

  list(limit = 100): PresentedMail[] {
    return this.db.all(
      `SELECT id, kind, recipient_phone AS recipientPhone, recipient_email AS recipientEmail, subject, body,
              status, sent_at AS sentAt, error, created_at AS createdAt
       FROM EmailsOutbox ORDER BY created_at DESC LIMIT ?`,
      limit,
    );
  }

  count(status: 'PENDING' | 'SENT' | 'FAILED'): number {
    return (this.db.all<{ count: number }>('SELECT COUNT(*) AS count FROM EmailsOutbox WHERE status = ?', status)[0]?.count || 0);
  }

  pendingCount(): number {
    return this.count('PENDING');
  }

  async sendNow(id: string): Promise<SendResult> {
    const row = this.db.one<{ status: string; recipient_email: string | null }>('SELECT status, recipient_email FROM EmailsOutbox WHERE id = ?', id);
    if (!row) throw new Error('Mail introuvable.');
    if (row.status !== 'PENDING') return { id, sent: row.status === 'SENT' };

    const host = (process.env.SMTP_HOST || '').trim();
    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPassword = (process.env.SMTP_PASSWORD || '').trim();
    const from = (process.env.SMTP_FROM || 'bo@ecoforce.local').trim();
    const port = Number(process.env.SMTP_PORT || 25);
    const timeoutMs = Math.max(1000, Number(process.env.SMTP_TIMEOUT_MS || 15000));

    if (!host) {
      const error = 'Serveur SMTP non configuré (variable SMTP_HOST).';
      this.db.run("UPDATE EmailsOutbox SET status = 'FAILED', error = ? WHERE id = ?", [error, id]);
      return { id, sent: false, error };
    }
    if (!row.recipient_email) {
      const error = 'Adresse e-mail introuvable pour ce membre.';
      this.db.run("UPDATE EmailsOutbox SET status = 'FAILED', error = ? WHERE id = ?", [error, id]);
      return { id, sent: false, error };
    }

    const mail = this.db.one<{ subject: string; body: string }>('SELECT subject, body FROM EmailsOutbox WHERE id = ?', id)!;
    try {
      await sendViaSmtp({
        host,
        port,
        user: smtpUser || undefined,
        password: smtpPassword || undefined,
        from,
        to: row.recipient_email,
        subject: mail.subject,
        body: mail.body,
        timeoutMs,
      });
      this.db.run('UPDATE EmailsOutbox SET status = ?, sent_at = ?, error = NULL WHERE id = ?', [isoNow(), 'SENT', id]);
      return { id, sent: true };
    } catch (error) {
      const message = (error as Error).message;
      this.db.run("UPDATE EmailsOutbox SET status = 'FAILED', error = ? WHERE id = ?", [message, id]);
      return { id, sent: false, error: message };
    }
  }

  /** Met à jour un mail enregistré (permet de l’éditer après envoi manuel). */
  saveDraft(id: string, subject: string, body: string): void {
    this.db.run('UPDATE EmailsOutbox SET subject = ?, body = ? WHERE id = ?', [subject, body, id]);
  }

  /**
   * Diffusion à l’ensemble des membres actifs de la mutualité (outbox).
   * Retourne le nombre de mails enregistrés.
   */
  async broadcast(params: BroadcastParams): Promise<number> {
    const members = this.db.all<{ id: string; full_name: string; phone_number: string; email_address: string | null }>(
      `SELECT * FROM Users WHERE role = 'MEMBER' AND (is_active = 1 OR ?) ORDER BY member_code ASC`,
      params.includeSuspended ? 1 : 0,
    );
    const ids: string[] = [];
    for (const member of members) {
      const vars: MailVars = { name: member.full_name };
      if (params.subject) vars.subject = params.subject;
      if (params.body) vars.body = params.body;
      ids.push(
        this.enqueue({
          kind: 'BROADCAST',
          recipientPhone: member.phone_number,
          recipientEmail: member.email_address,
          recipientName: member.full_name,
          vars,
        }),
      );
    }
    return ids.length;
  }
}
