import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as os from 'node:os';
import * as path from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
// L'API est importée depuis la sortie tsc : le metadata des décorateurs Nest y est présent.
import { AppModule } from '../dist/app.module';

let app: INestApplication;
let server: any;
let memberToken: string;
let adminToken: string;

beforeAll(async () => {
  process.env.ECOFORCE_DB_DIR = path.join(os.tmpdir(), `ecoforce-e2e-${Date.now()}`);
  process.env.ECOFORCE_DB_NAME = 'test.db';
  process.env.JWT_SECRET = 'e2e-secret-long-et-aleatoire-0123456789';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_MASTER_PASSWORD = 'Admin@Ecoforce2026!';
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();
  server = app.getHttpServer();
  memberToken = (await request(server).post('/api/auth/member/login').send({ name: 'Alice Mukendi', password: '123456' })).body.token;
  adminToken = (await request(server).post('/api/auth/admin/login').send({ username: 'admin', password: 'Admin@Ecoforce2026!' })).body.token;
});

afterAll(async () => {
  await app?.close();
});

describe('API ECOFORCE (intégration)', () => {
  it('répond au contrôle de santé', async () => {
    const response = await request(server).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
  });

  it('protège le tableau de bord membre', async () => {
    expect((await request(server).get('/api/member/dashboard')).status).toBe(401);
    const response = await request(server).get('/api/member/dashboard').set('Authorization', `Bearer ${memberToken}`);
    expect(response.status).toBe(200);
    expect(response.body.savings.paidMonths).toBeGreaterThan(0);
    expect(Array.isArray(response.body.debts)).toBe(true);
    expect(response.body.estimation.totalInterest).toBeGreaterThan(0);
    expect(response.body.estimation.net).toBeGreaterThan(0);
  });

  it('protège le portail administrateur (nom + mot de passe, tentatives illimitées)', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const wrong = await request(server).post('/api/auth/admin/login').send({ username: 'admin', password: 'nimportequoi' });
      expect(wrong.status).toBe(401);
    }
    const good = await request(server).post('/api/auth/admin/login').send({ username: 'admin', password: 'Admin@Ecoforce2026!' });
    expect(good.status).toBe(201);
    expect(good.body.token).toBeTruthy();
    expect((await request(server).get('/api/admin/overview')).status).toBe(401);
    expect((await request(server).get('/api/admin/overview').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
  });

  it('gère le cycle complet : membre, cotisation, dette, remboursement, réclamation', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const created = await request(server)
      .post('/api/admin/members')
      .set(auth)
      .send({ fullName: 'Test Membre', phone: '+243899999999', monthlyCommitment: 75, socialFund: 5 });
    expect(created.status).toBe(201);
    expect(created.body.initialPassword).toBeTruthy();
    const memberId = created.body.id;

    const contribution = await request(server)
      .post('/api/admin/contributions')
      .set(auth)
      .send({ memberId, monthNumber: 1, amount: 75 });
    expect(contribution.status).toBe(201);

    const debt = await request(server).post('/api/admin/debts').set(auth).send({ memberId, principal: 100 });
    expect(debt.status).toBe(201);
    const apply = await request(server).post('/api/admin/cycle/apply-interest').set(auth).send({ period: '2099-01' });
    expect(apply.body.applied).toBeGreaterThan(0);
    const debts = await request(server).get('/api/admin/debts').set(auth);
    const target = debts.body.find((row: any) => row.id === debt.body.id);
    expect(target.balance).toBe(110);

    const repay = await request(server).post(`/api/admin/debts/${debt.body.id}/repay`).set(auth).send({ amount: 50 });
    expect(repay.body.remaining).toBe(60);

    const claim = await request(server)
      .post('/api/member/claims')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ category: 'OTHER', description: 'Test de réclamation via API' });
    expect(claim.status).toBe(201);
    const processed = await request(server)
      .patch(`/api/admin/claims/${claim.body.id}`)
      .set(auth)
      .send({ status: 'RESOLVED', adminResponse: 'Régularisé', regularization: { month: 2, amount: 75 } });
    expect(processed.status).toBe(200);
    expect(processed.body.claim.status).toBe('RESOLVED');

    const preview = await request(server).get('/api/admin/cycle/close-preview').set(auth);
    expect(preview.status).toBe(200);
    expect(preview.body.totals.totalInterest).toBeGreaterThan(0);
    expect(preview.body.members.length).toBeGreaterThan(0);
    const csv = await request(server).get('/api/admin/cycle/report').set(auth);
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('Capital');
  });

  it('connexion membre par nom + mot de passe attribué par l’admin', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const created = await request(server)
      .post('/api/admin/members')
      .set(auth)
      .send({ fullName: 'Nouveau Membre', phone: '+243899999998', monthlyCommitment: 50, password: 'MotDePasse@123' });
    expect(created.status).toBe(201);
    expect(created.body.initialPassword).toBe('MotDePasse@123');
    // Connexion avec le nom (insensible à la casse) + mot de passe attribué.
    const login = await request(server).post('/api/auth/member/login').send({ name: created.body.fullName.toUpperCase(), password: 'MotDePasse@123' });
    expect(login.status).toBe(201);
    expect(login.body.requiresPasswordChange).toBe(false);
    const memberAuth = { Authorization: `Bearer ${login.body.token}` };
    expect((await request(server).get('/api/member/dashboard').set(memberAuth)).status).toBe(200);
    // Mauvais mot de passe refusé.
    expect((await request(server).post('/api/auth/member/login').send({ name: created.body.fullName, password: 'mauvais' })).status).toBe(401);
    // Changement de mot de passe volontaire reste possible.
    const changed = await request(server)
      .post('/api/auth/password/change')
      .set(memberAuth)
      .send({ currentPassword: 'MotDePasse@123', newPassword: 'Nouveau@Code2026' });
    expect(changed.status).toBe(201);
    const dashboard = await request(server).get('/api/member/dashboard').set('Authorization', `Bearer ${changed.body.token}`);
    expect(dashboard.status).toBe(200);
  });
});

describe('API ECOFORCE — analyse intelligente', () => {
  it('protège les endpoints IA par les rôles', async () => {
    expect((await request(server).get('/api/admin/ai/insights')).status).toBe(401);
    expect((await request(server).get('/api/member/ai/advice')).status).toBe(401);
  });

  it('produit une synthèse analytique complète', async () => {
    const response = await request(server).get('/api/admin/ai/insights').set('Authorization', `Bearer ${adminToken}`);
    expect(response.status).toBe(200);
    expect(response.body.provider.mode).toBe('local');
    expect(typeof response.body.summary).toBe('string');
    expect(response.body.summary.length).toBeGreaterThan(40);
    expect(response.body.metrics.members).toBeGreaterThanOrEqual(5);
    expect(response.body.metrics.projectedSavings).toBeGreaterThanOrEqual(response.body.metrics.totalSavings);
    expect(response.body.forecast.months).toHaveLength(12);
    expect(response.body.forecast.confidence).toBeGreaterThanOrEqual(35);
    expect(response.body.riskScores.length).toBeGreaterThanOrEqual(5);
    expect(response.body.riskScores[0].score).toBeGreaterThanOrEqual(response.body.riskScores.at(-1).score);
    expect(Array.isArray(response.body.anomalies)).toBe(true);
    expect(response.body.highlights).toHaveLength(4);
    expect(response.body.recommendations.length).toBeGreaterThan(0);
  });

  it('expose les scores de risque et la prévision séparément', async () => {
    const risk = await request(server).get('/api/admin/ai/risk-scores').set('Authorization', `Bearer ${adminToken}`);
    expect(risk.status).toBe(200);
    expect(risk.body.riskScores.length).toBeGreaterThanOrEqual(5);
    expect(risk.body.riskScores[0]).toHaveProperty('memberCode');

    const forecast = await request(server).get('/api/admin/ai/forecast').set('Authorization', `Bearer ${adminToken}`);
    expect(forecast.status).toBe(200);
    expect(forecast.body.forecast.months).toHaveLength(12);
    expect(forecast.body.forecast.method).toContain('Régression');
  });

  it('répond à une question en langage naturel', async () => {
    const response = await request(server)
      .post('/api/admin/ai/ask')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ question: 'Quels sont les membres à risque ?' });
    expect(response.status).toBe(201);
    expect(response.body.answer.length).toBeGreaterThan(20);
    expect(response.body.provider.mode).toBe('local');
    expect(Array.isArray(response.body.sources)).toBe(true);
  });

  it('rejette une question trop courte', async () => {
    const response = await request(server)
      .post('/api/admin/ai/ask')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ question: 'a' });
    expect(response.status).toBe(400);
  });

  it('fournit un conseil personnalisé au membre', async () => {
    const response = await request(server).get('/api/member/ai/advice').set('Authorization', `Bearer ${memberToken}`);
    expect(response.status).toBe(200);
    expect(response.body.risk.score).toBeGreaterThanOrEqual(0);
    expect(response.body.risk.score).toBeLessThanOrEqual(100);
    expect(response.body.projection).toHaveProperty('net');
    expect(response.body.tips.length).toBeGreaterThan(0);
    expect(response.body.provider.mode).toBe('local');
  });
});

describe('API ECOFORCE — paramètres globaux, mails et évolution', () => {
  it('lit et modifie les paramètres globaux (taux d’intérêt)', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const before = await request(server).get('/api/admin/settings').set(auth);
    expect(before.status).toBe(200);
    expect(before.body.maintenance404).toBe(false);
    const updated = await request(server).patch('/api/admin/settings').set(auth).send({ interestRatePercent: 12.5 });
    expect(updated.status).toBe(200);
    expect(updated.body.interestRatePercent).toBeCloseTo(12.5, 1);
    expect(updated.body.maintenance404).toBe(false);
    const restored = await request(server).patch('/api/admin/settings').set(auth).send({ interestRatePercent: 10 });
    expect(restored.body.interestRatePercent).toBeCloseTo(10, 1);
  });

  it('active et désactive le mode 404 global', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    await request(server).patch('/api/admin/settings').set(auth).send({ maintenance404: true });
    const blocked = await request(server).get('/api/admin/settings').set(auth);
    expect(blocked.status).toBe(404);
    const publicSettings = await request(server).get('/api/public/settings');
    expect(publicSettings.status).toBe(200);
    expect(publicSettings.body.maintenance).toBe(true);
    const restored = await request(server).patch('/api/admin/settings').set(auth).send({ maintenance404: false });
    expect(restored.status).toBe(200);
    expect(restored.body.maintenance404).toBe(false);
  });

  it('vérifie les mails : outbox, comptages et diffusion', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const members = await request(server).get('/api/admin/members/details').set(auth);
    expect(members.status).toBe(200);
    const memberCount = members.body.length;
    const summary = await request(server).get('/api/admin/mails').set(auth);
    expect(summary.status).toBe(200);
    expect(summary.body.mails).toBeInstanceOf(Array);
    expect(summary.body.total).toBe(summary.body.mails.length);
    const broadcast = await request(server).post('/api/admin/mails/broadcast').set(auth).send({ subject: 'Test diffusion ECOFORCE' });
    expect(broadcast.status).toBe(201);
    expect(broadcast.body.sent).toBeGreaterThanOrEqual(memberCount);
    const after = await request(server).get('/api/admin/mails').set(auth);
    expect(after.body.pending + after.body.sent + after.body.failed).toBe(after.body.total);
    const welcome = after.body.mails.find((mail: { subject: string }) => mail.subject.includes('Bienvenue'));
    expect(welcome).toBeTruthy();
  });

  it('expose l’évolution des cotisations', async () => {
    const evolution = await request(server).get('/api/admin/evolution').set('Authorization', `Bearer ${adminToken}`);
    expect(evolution.status).toBe(200);
    expect(evolution.body.months).toHaveLength(12);
    expect(evolution.body.series.length).toBeGreaterThan(0);
    expect(evolution.body.series[0].monthly).toHaveLength(12);
  });

  it('valide un paiement avec le consentement du membre', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const members = await request(server).get('/api/admin/members/details').set(auth);
    const member = members.body.find((row: { isActive: boolean }) => row.isActive);
    expect(member).toBeTruthy();
    const recorded = await request(server)
      .post('/api/admin/contributions')
      .set(auth)
      .send({ memberId: member.id, monthNumber: 7, amount: 120, requireAcceptance: true });
    expect(recorded.status).toBe(201);
    expect(recorded.body.requireAcceptance).toBe(true);

    const memberAuth = { Authorization: `Bearer ${memberToken}` };
    const pending = await request(server).get('/api/member/pending-contributions').set(memberAuth);
    expect(pending.status).toBe(200);
    const pendingEntry = pending.body.find((item: { memberCode: string }) => item.memberCode === member.memberCode);
    expect(pendingEntry).toBeTruthy();
    expect(pendingEntry.month).toBe(7);
    expect(pendingEntry.amount).toBe(120);

    const accepted = await request(server).post(`/api/member/contributions/${pendingEntry.id}/accept`).set(memberAuth);
    expect(accepted.status).toBe(201);

    const dashboard = await request(server).get('/api/member/dashboard').set(memberAuth);
    expect(dashboard.status).toBe(200);
    const savings = dashboard.body.savings;
    expect(savings.capitalCents).toBeGreaterThan(0);

    const pendingAfter = await request(server).get('/api/member/pending-contributions').set(memberAuth);
    expect(pendingAfter.body.find((item: { id: string }) => item.id === pendingEntry.id)).toBeUndefined();
  });
});

describe('API ECOFORCE — membres, période d’exercice, base de données', () => {
  it('supprime un membre avec suppression de ses données liées', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const created = await request(server).post('/api/admin/members').set(auth).send({ fullName: 'Supprimer Me', phone: '+243899999990', monthlyCommitment: 10 });
    expect(created.status).toBe(201);
    const memberId = created.body.id;
    const contribution = await request(server).post('/api/admin/contributions').set(auth).send({ memberId, monthNumber: 3, amount: 5 });
    expect(contribution.status).toBe(201);
    const deleted = await request(server).delete(`/api/admin/members/${memberId}`).set(auth);
    expect(deleted.status).toBe(200);
    const members = await request(server).get('/api/admin/members/details').set(auth);
    expect(members.body.find((row: { id: string }) => row.id === memberId)).toBeUndefined();
    const ledger = await request(server).get('/api/admin/ledger').set(auth);
    expect(ledger.body.find((row: { user_id?: string }) => row.user_id === memberId)).toBeUndefined();
    const deletedAgain = await request(server).delete(`/api/admin/members/${memberId}`).set(auth);
    expect(deletedAgain.status).toBe(404);
  });

  it('exporte les membres et les cotisations en CSV', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const membersCsv = await request(server).get('/api/admin/members/csv').set(auth);
    expect(membersCsv.status).toBe(200);
    expect(membersCsv.text).toContain('Code');
    expect(membersCsv.text).toContain('ECO-');
    const contributionsCsv = await request(server).get('/api/admin/cycle/contributions/csv').set(auth);
    expect(contributionsCsv.status).toBe(200);
    expect(contributionsCsv.text).toContain('"Date"');
    expect(contributionsCsv.text).toContain('"Membre"');
    expect(contributionsCsv.text).toContain('ECO-001');
  });

  it('définit le début et la fin de l’exercice actif', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const settings = await request(server).get('/api/admin/settings').set(auth);
    expect(settings.status).toBe(200);
    const cycle = (await request(server).get('/api/admin/cycle/history').set(auth)).body.find((row: { id: string }) => row.id === settings.body.cycleId);
    expect(cycle).toBeTruthy();
    const period = await request(server).post('/api/admin/cycle/period').set(auth).send({ startDate: cycle.start_date.slice(0, 10), endDate: cycle.end_date.slice(0, 10) });
    expect(period.status).toBe(201);
    expect(period.body.status).toBe('ACTIVE');
    const reversed = await request(server).post('/api/admin/cycle/period').set(auth).send({ startDate: '2027-01-01', endDate: '2026-01-01' });
    expect(reversed.status).toBe(400);
    const bad = await request(server).post('/api/admin/cycle/period').set(auth).send({ startDate: 'not-a-date', endDate: cycle.endDate });
    expect(bad.status).toBe(400);
  });

  it('vide la base avec les données de démonstration', async () => {
    const auth = { Authorization: `Bearer ${adminToken}` };
    const reset = await request(server).post('/api/admin/database/reset').set(auth).send({ reseedDemo: true });
    expect(reset.status).toBe(201);
    expect(reset.body.reseedDemo).toBe(true);
    const adminToken2 = (await request(server).post('/api/auth/admin/login').send({ username: 'admin', password: 'Admin@Ecoforce2026!' })).body.token;
    const auth2 = { Authorization: `Bearer ${adminToken2}` };
    const overview = await request(server).get('/api/admin/overview').set(auth2);
    expect(overview.status).toBe(200);
    expect(overview.body.members).toBeGreaterThan(0);
    expect((await request(server).get('/api/admin/cycle/history').set(auth2)).body.length).toBe(1);
  });
});
