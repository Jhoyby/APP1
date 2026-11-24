import { Injectable } from '@nestjs/common';
import {
  ClaimRow,
  ContributionRow,
  CycleRow,
  DatabaseService,
  DebtRow,
  UserRow,
  isoNow,
} from '../database/database.service';
import { FinanceService } from '../finance/finance.service';
import { prorataShare, sumCents } from '../common/money';
import {
  Anomaly,
  RiskLevel,
  RiskResult,
  clamp,
  computeRisk,
  detectSeriesAnomalies,
  forecastSeries,
  formatCDF,
  linearRegression,
  mean,
  monthLabel,
  round2,
} from './analytics';
import { LlmProvider } from './llm.provider';

export type InsightTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface AiInsight {
  title: string;
  detail: string;
  tone: InsightTone;
}

export interface AiRecommendation {
  title: string;
  detail: string;
  priority: 'high' | 'medium' | 'low';
}

export interface AiMemberRisk {
  userId: string;
  memberCode: string;
  fullName: string;
  score: number;
  level: RiskLevel;
  paidMonths: number;
  capital: number;
  debt: number;
  openClaims: number;
  mainFactor: string;
  projectedNet: number;
}

export interface AiForecastMonth {
  month: number;
  label: string;
  actual: number | null;
  projected: number | null;
}

export interface AiProviderInfo {
  mode: 'local' | 'llm';
  name: string;
  model: string | null;
}

export interface AiInsights {
  generatedAt: string;
  provider: AiProviderInfo;
  cycle: ReturnType<FinanceService['presentCycle']>;
  summary: string;
  highlights: AiInsight[];
  recommendations: AiRecommendation[];
  metrics: {
    totalSavings: number;
    totalInterest: number;
    totalDebt: number;
    projectedSavings: number;
    projectedInterest: number;
    projectedDebt: number;
    projectedPayout: number;
    averageRisk: number;
    highRiskMembers: number;
    anomalyCount: number;
    openClaims: number;
    members: number;
    currentMonth: number;
  };
  forecast: {
    months: AiForecastMonth[];
    confidence: number;
    method: string;
    projectedSavings: number;
    projectedInterest: number;
    projectedDebt: number;
    projectedPayout: number;
  };
  riskScores: AiMemberRisk[];
  anomalies: Anomaly[];
}

export interface MemberAiAdvice {
  generatedAt: string;
  provider: AiProviderInfo;
  risk: RiskResult;
  projection: {
    capital: number;
    dividend: number;
    debt: number;
    net: number;
    projectedInterest: number;
  };
  tips: AiInsight[];
}

interface AiContext {
  cycle: CycleRow;
  elapsed: number;
  members: UserRow[];
  savingsByMember: Map<string, ReturnType<FinanceService['savingsFor']>>;
  paidMonthsByMember: Map<string, Set<number>>;
  debtByMember: Map<string, number>;
  claimsByMember: Map<string, ClaimRow[]>;
  monthlyEuros: number[];
  totalSavings: number;
  totalInterest: number;
  totalDebt: number;
  openClaims: number;
  projectedSavings: number;
  projectedInterest: number;
  projectedDebt: number;
  projectedPayout: number;
  confidence: number;
}

const CACHE_TTL_MS = 60_000;
const SYSTEM_PROMPT =
  "Tu es l'analyste financier de ECOFORCE, une mutualité d'épargne et de crédit solidaire. " +
  'Réponds en français, de façon concise, professionnelle et bienveillante. ' +
  'Appuie chaque affirmation sur les chiffres fournis. Aucune donnée personnelle sensible ' +
  "(téléphone, mot de passe) ne doit être citée. N'invente jamais de montant. 3 phrases maximum.";

@Injectable()
export class AiService {
  private cache: { at: number; data: AiInsights } | null = null;

  constructor(
    private readonly db: DatabaseService,
    private readonly finance: FinanceService,
    private readonly llm: LlmProvider,
  ) {}

  // --------------------------------------------------------------- contexte

  private buildContext(): AiContext {
    const cycle = this.finance.activeCycle();
    const elapsed = this.finance.cycleProgress(cycle).currentMonth;
    const members = this.db.all<UserRow>("SELECT * FROM Users WHERE role = 'MEMBER' AND is_active = 1 ORDER BY member_code ASC");
    const contributions = this.db.all<ContributionRow>(
      "SELECT * FROM Contributions WHERE cycle_id = ? AND fund_type = 'SAVINGS'",
      cycle.id,
    );
    const debts = this.db.all<DebtRow>('SELECT * FROM Debts WHERE cycle_id = ?', cycle.id);
    const claims = this.db.all<ClaimRow>('SELECT * FROM Claims WHERE cycle_id = ? OR cycle_id IS NULL', cycle.id);

    const monthlyCents = Array.from({ length: 12 }, () => 0);
    const paidMonthsByMember = new Map<string, Set<number>>();
    for (const row of contributions) {
      monthlyCents[row.month_number - 1] += row.amount_paid_cents;
      const set = paidMonthsByMember.get(row.user_id) || new Set<number>();
      set.add(row.month_number);
      paidMonthsByMember.set(row.user_id, set);
    }

    const debtByMember = new Map<string, number>();
    for (const debt of debts) {
      if (debt.status !== 'ACTIVE') continue;
      debtByMember.set(debt.user_id, (debtByMember.get(debt.user_id) || 0) + debt.current_balance_cents);
    }

    const claimsByMember = new Map<string, ClaimRow[]>();
    for (const claim of claims) {
      const list = claimsByMember.get(claim.user_id) || [];
      list.push(claim);
      claimsByMember.set(claim.user_id, list);
    }

    const savingsByMember = new Map<string, ReturnType<FinanceService['savingsFor']>>();
    for (const member of members) savingsByMember.set(member.id, this.finance.savingsFor(member.id, cycle.id));

    const monthlyEuros = monthlyCents.map((cents) => cents / 100);
    const totalSavings = sumCents(monthlyCents) / 100;
    const totalInterest = sumCents(debts.map((debt) => debt.accrued_interest_cents)) / 100;
    const totalDebt = sumCents(debts.filter((debt) => debt.status === 'ACTIVE').map((debt) => debt.current_balance_cents)) / 100;
    const openClaims = claims.filter((claim) => claim.status === 'OPEN' || claim.status === 'IN_REVIEW').length;

    const remaining = Math.max(0, 12 - elapsed);
    const projectedMonthly = forecastSeries(monthlyEuros.slice(0, elapsed), remaining);
    const projectedSavings = round2(totalSavings + sumCents(projectedMonthly));
    const rate = cycle.interest_rate_bps / 10_000;
    const projectedDebt = round2(totalDebt * Math.pow(1 + rate, remaining));
    const futureInterest = Math.max(0, projectedDebt - totalDebt);
    const projectedInterest = round2(totalInterest + futureInterest);
    const projectedPayout = round2(projectedSavings + projectedInterest - projectedDebt);

    const history = monthlyEuros.slice(0, elapsed);
    const model = linearRegression(history.map((value, index) => ({ x: index + 1, y: value })));
    let confidence = Math.round(clamp(45 + model.r2 * 50, 45, 95));
    if (elapsed < 4) confidence = Math.max(35, confidence - 15);
    if (elapsed >= 8) confidence = Math.min(97, confidence + 3);

    return {
      cycle,
      elapsed,
      members,
      savingsByMember,
      paidMonthsByMember,
      debtByMember,
      claimsByMember,
      monthlyEuros,
      totalSavings,
      totalInterest,
      totalDebt,
      openClaims,
      projectedSavings,
      projectedInterest,
      projectedDebt,
      projectedPayout,
      confidence,
    };
  }

  private buildRiskScores(context: AiContext): AiMemberRisk[] {
    return context.members
      .map((member) => {
        const savings = context.savingsByMember.get(member.id)!;
        const capital = savings.capitalCents / 100;
        const debt = (context.debtByMember.get(member.id) || 0) / 100;
        const memberClaims = context.claimsByMember.get(member.id) || [];
        const openClaims = memberClaims.filter((claim) => claim.status === 'OPEN' || claim.status === 'IN_REVIEW').length;
        const paid = context.paidMonthsByMember.get(member.id) || new Set<number>();
        const risk = computeRisk({
          paidMonths: savings.paidMonths,
          elapsedMonths: context.elapsed,
          capital,
          debt,
          openClaims,
          totalClaims: memberClaims.length,
          missedLastMonth: !paid.has(context.elapsed),
          missedPreviousMonth: context.elapsed > 1 && !paid.has(context.elapsed - 1),
        });
        const mainFactor = [...risk.factors].sort((a, b) => b.points - a.points)[0]?.label || 'Situation stable';
        const projectedDividend =
          context.totalSavings > 0
            ? prorataShare(savings.capitalCents, Math.round(context.totalSavings * 100), Math.round(context.projectedInterest * 100)) / 100
            : 0;
        return {
          userId: member.id,
          memberCode: member.member_code,
          fullName: member.full_name,
          score: risk.score,
          level: risk.level,
          paidMonths: savings.paidMonths,
          capital,
          debt,
          openClaims,
          mainFactor,
          projectedNet: round2(capital + projectedDividend - debt),
        };
      })
      .sort((a, b) => b.score - a.score);
  }

  private buildAnomalies(context: AiContext, riskScores: AiMemberRisk[]): Anomaly[] {
    const labels = Array.from({ length: context.elapsed }, (_, index) => monthLabel(index + 1));
    const anomalies = detectSeriesAnomalies(context.monthlyEuros.slice(0, context.elapsed), labels, 1.8);

    for (const member of riskScores) {
      if (member.debt <= 0) continue;
      const ratio = member.capital > 0 ? member.debt / member.capital : 1;
      if (ratio >= 1.5) {
        anomalies.push({
          id: `debt-${member.userId}`,
          severity: ratio >= 2.5 ? 'high' : 'medium',
          title: `Endettement élevé — ${member.memberCode}`,
          detail: `${member.fullName} : dette de ${formatCDF(member.debt)} pour ${formatCDF(member.capital)} de capital (${Math.round(ratio * 100)} %).`,
          metric: member.debt,
        });
      }
    }

    if (context.openClaims >= 3) {
      anomalies.push({
        id: 'claims-volume',
        severity: 'medium',
        title: 'Volume de réclamations inhabituel',
        detail: `${context.openClaims} réclamations ouvertes : un pic peut révéler un problème de saisie ou de communication.`,
        metric: context.openClaims,
      });
    }

    if (context.elapsed >= 3) {
      const average = mean(context.monthlyEuros.slice(0, context.elapsed - 1).filter((value) => value > 0));
      const last = context.monthlyEuros[context.elapsed - 1];
      if (average > 0 && last < average * 0.6) {
        anomalies.push({
          id: 'savings-drop',
          severity: 'medium',
          title: 'Baisse récente des cotisations',
          detail: `Le mois ${context.elapsed} affiche ${formatCDF(last)} contre ${formatCDF(average)} en moyenne (${Math.round((last / average - 1) * 100)} %).`,
          metric: last,
        });
      }
    }

    return anomalies.slice(0, 12);
  }

  private buildHighlights(context: AiContext, riskScores: AiMemberRisk[], anomalies: Anomaly[]): AiInsight[] {
    const highRisk = riskScores.filter((row) => row.level === 'HIGH' || row.level === 'CRITICAL').length;
    const collectionRate = context.projectedSavings > 0 ? Math.round((context.totalSavings / context.projectedSavings) * 100) : 0;
    return [
      {
        title: 'Épargne collective',
        detail: `${formatCDF(context.totalSavings)} déjà collectés, soit ${collectionRate} % de la projection de clôture (${formatCDF(context.projectedSavings)}).`,
        tone: collectionRate >= 60 ? 'success' : 'info',
      },
      {
        title: 'Risque du portefeuille',
        detail:
          highRisk > 0
            ? `${highRisk} membre(s) sur ${riskScores.length} en risque élevé ou critique. Score moyen : ${Math.round(mean(riskScores.map((row) => row.score)))}/100.`
            : `Aucun risque élevé détecté. Score moyen : ${Math.round(mean(riskScores.map((row) => row.score)))}/100.`,
        tone: highRisk > 0 ? 'warning' : 'success',
      },
      {
        title: 'Intérêts et dettes',
        detail: `${formatCDF(context.totalInterest)} d'intérêts générés, ${formatCDF(context.projectedInterest)} projetés. Encours de dette : ${formatCDF(context.totalDebt)}.`,
        tone: context.totalDebt > context.totalSavings * 0.5 ? 'warning' : 'info',
      },
      {
        title: 'Qualité des données',
        detail:
          anomalies.length > 0
            ? `${anomalies.length} anomalie(s) détectée(s) : à vérifier avant la clôture.`
            : 'Aucune anomalie statistique notable sur les cotisations et les dettes.',
        tone: anomalies.some((item) => item.severity === 'high') ? 'danger' : anomalies.length > 0 ? 'warning' : 'success',
      },
    ];
  }

  private buildRecommendations(context: AiContext, riskScores: AiMemberRisk[], anomalies: Anomaly[]): AiRecommendation[] {
    const recommendations: AiRecommendation[] = [];
    const atRisk = riskScores.filter((row) => row.level === 'HIGH' || row.level === 'CRITICAL');

    if (atRisk.length > 0) {
      recommendations.push({
        title: 'Relancer les membres à risque',
        detail: `Contacter en priorité ${atRisk.slice(0, 4).map((row) => `${row.fullName} (${row.memberCode}, score ${row.score})`).join(', ')}.`,
        priority: 'high',
      });
    }

    if (context.openClaims > 0) {
      recommendations.push({
        title: 'Traiter les réclamations ouvertes',
        detail: `${context.openClaims} demande(s) attendent une réponse. Une résolution rapide limite les litiges de clôture.`,
        priority: context.openClaims >= 3 ? 'high' : 'medium',
      });
    }

    if (anomalies.length > 0) {
      recommendations.push({
        title: 'Vérifier les écarts détectés',
        detail: `${anomalies.length} signal(aux) statistique(s) : contrôler les saisies de cotisations et les encours de dette concernés.`,
        priority: anomalies.some((item) => item.severity === 'high') ? 'high' : 'medium',
      });
    }

    const target = sumCents(context.members.map((member) => member.monthly_commitment_cents)) * 12 / 100;
    if (target > 0 && context.projectedSavings < target * 0.9) {
      recommendations.push({
        title: 'Plan de relance des cotisations',
        detail: `La projection (${formatCDF(context.projectedSavings)}) reste sous l'objectif de ${formatCDF(target)}. Un rappel ciblé des mois manquants est recommandé.`,
        priority: 'medium',
      });
    }

    if (context.projectedDebt > context.projectedSavings * 0.25) {
      recommendations.push({
        title: 'Constituer une provision de risque',
        detail: `La dette projetée (${formatCDF(context.projectedDebt)}) dépasse 25 % de l'épargne projetée. Prévoir une réserve avant répartition.`,
        priority: 'medium',
      });
    }

    if (recommendations.length === 0) {
      recommendations.push({
        title: 'Maintenir le cap',
        detail: 'Les indicateurs sont sains : poursuivre le suivi mensuel et informer les membres de leur part projetée.',
        priority: 'low',
      });
    }

    return recommendations.slice(0, 5);
  }

  private buildForecastMonths(context: AiContext): AiForecastMonth[] {
    const remaining = Math.max(0, 12 - context.elapsed);
    const projected = forecastSeries(context.monthlyEuros.slice(0, context.elapsed), remaining);
    return Array.from({ length: 12 }, (_, index) => {
      const month = index + 1;
      const actual = month <= context.elapsed ? round2(context.monthlyEuros[index]) : null;
      const projection = month > context.elapsed ? round2(projected[month - context.elapsed - 1] || 0) : null;
      return { month, label: monthLabel(month), actual, projected: projection };
    });
  }

  // ------------------------------------------------------------- synthèse

  async insights(force = false): Promise<AiInsights> {
    if (!force && this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.data;

    const context = this.buildContext();
    const riskScores = this.buildRiskScores(context);
    const anomalies = this.buildAnomalies(context, riskScores);
    const highRiskMembers = riskScores.filter((row) => row.level === 'HIGH' || row.level === 'CRITICAL').length;
    const averageRisk = Math.round(mean(riskScores.map((row) => row.score)));

    const fallbackSummary = [
      `Au mois ${context.elapsed}/12, la caisse a collecté ${formatCDF(context.totalSavings)} et généré ${formatCDF(context.totalInterest)} d'intérêts.`,
      `La projection de clôture atteint ${formatCDF(context.projectedSavings)} d'épargne et ${formatCDF(context.projectedInterest)} d'intérêts, soit ${formatCDF(context.projectedPayout)} nets après ${formatCDF(context.projectedDebt)} de dettes.`,
      highRiskMembers > 0
        ? `${highRiskMembers} membre(s) sur ${context.members.length} présentent un risque élevé ou critique ; ${anomalies.length} anomalie(s) méritent une vérification.`
        : `Aucun risque critique détecté ; ${anomalies.length} anomalie(s) de faible ampleur à surveiller.`,
    ].join(' ');

    const llmSummary = this.llm.enabled
      ? await this.llm.complete(
          SYSTEM_PROMPT,
          `Voici les agrégats de l'exercice ${context.cycle.name} (mois ${context.elapsed}/12) :\n` +
            JSON.stringify({
              epargne_collectee: context.totalSavings,
              interets_generes: context.totalInterest,
              dette_active: context.totalDebt,
              projection_epargne: context.projectedSavings,
              projection_interets: context.projectedInterest,
              projection_dette: context.projectedDebt,
              projection_part_nette: context.projectedPayout,
              membres: context.members.length,
              score_risque_moyen: averageRisk,
              membres_a_risque: highRiskMembers,
              anomalies: anomalies.map((item) => item.title),
            }) +
            '\nRédige une synthèse de 3 phrases pour le conseil d’administration.',
        )
      : null;

    const data: AiInsights = {
      generatedAt: isoNow(),
      provider: this.llm.details,
      cycle: this.finance.presentCycle(context.cycle),
      summary: llmSummary || fallbackSummary,
      highlights: this.buildHighlights(context, riskScores, anomalies),
      recommendations: this.buildRecommendations(context, riskScores, anomalies),
      metrics: {
        totalSavings: context.totalSavings,
        totalInterest: context.totalInterest,
        totalDebt: context.totalDebt,
        projectedSavings: context.projectedSavings,
        projectedInterest: context.projectedInterest,
        projectedDebt: context.projectedDebt,
        projectedPayout: context.projectedPayout,
        averageRisk,
        highRiskMembers,
        anomalyCount: anomalies.length,
        openClaims: context.openClaims,
        members: context.members.length,
        currentMonth: context.elapsed,
      },
      forecast: {
        months: this.buildForecastMonths(context),
        confidence: context.confidence,
        method: 'Régression linéaire des cotisations + intérêts composés',
        projectedSavings: context.projectedSavings,
        projectedInterest: context.projectedInterest,
        projectedDebt: context.projectedDebt,
        projectedPayout: context.projectedPayout,
      },
      riskScores,
      anomalies,
    };

    this.cache = { at: Date.now(), data };
    return data;
  }

  // ---------------------------------------------------------------- membre

  memberAdvice(userId: string): MemberAiAdvice {
    const context = this.buildContext();
    const member = this.finance.findUser(userId);
    const savings = context.savingsByMember.get(userId) || this.finance.savingsFor(userId, context.cycle.id);
    const capital = savings.capitalCents / 100;
    const debt = (context.debtByMember.get(userId) || 0) / 100;
    const claims = context.claimsByMember.get(userId) || [];
    const openClaims = claims.filter((claim) => claim.status === 'OPEN' || claim.status === 'IN_REVIEW').length;
    const paid = context.paidMonthsByMember.get(userId) || new Set<number>();
    const risk = computeRisk({
      paidMonths: savings.paidMonths,
      elapsedMonths: context.elapsed,
      capital,
      debt,
      openClaims,
      totalClaims: claims.length,
      missedLastMonth: !paid.has(context.elapsed),
      missedPreviousMonth: context.elapsed > 1 && !paid.has(context.elapsed - 1),
    });

    const dividend =
      context.totalSavings > 0
        ? prorataShare(savings.capitalCents, Math.round(context.totalSavings * 100), Math.round(context.projectedInterest * 100)) / 100
        : 0;
    const net = round2(capital + dividend - debt);
    const missingMonths = Math.max(0, context.elapsed - savings.paidMonths);

    const tips: AiInsight[] = [];
    if (missingMonths > 0) {
      tips.push({
        title: 'Régulariser vos cotisations',
        detail: `${missingMonths} mois de l'exercice ne sont pas encore couverts. Un versement de ${formatCDF(missingMonths * (member.monthly_commitment_cents / 100))} vous remettrait à jour.`,
        tone: 'warning',
      });
    } else {
      tips.push({
        title: 'Excellente régularité',
        detail: `Vous avez couvert ${savings.paidMonths} mois sur ${context.elapsed} depuis le début de l'exercice. Continuez ainsi !`,
        tone: 'success',
      });
    }

    if (debt > 0) {
      tips.push({
        title: 'Anticiper le coût de la dette',
        detail: `Votre encours de ${formatCDF(debt)} progresse de 10 % par mois s'il n'est pas remboursé. Un remboursement partiel réduit immédiatement les intérêts.`,
        tone: debt > capital * 1.5 ? 'danger' : 'info',
      });
    }

    if (openClaims > 0) {
      tips.push({
        title: 'Suivi de votre réclamation',
        detail: `${openClaims} demande(s) sont en cours d'examen. Vous serez notifié dès qu'une décision est prise.`,
        tone: 'info',
      });
    }

    tips.push({
      title: 'Projection de votre part',
      detail: `À la clôture, votre part nette est estimée à ${formatCDF(net)} (capital ${formatCDF(capital)} + dividende ${formatCDF(dividend)} − dette ${formatCDF(debt)}).`,
      tone: 'success',
    });

    return {
      generatedAt: isoNow(),
      provider: this.llm.details,
      risk,
      projection: {
        capital: round2(capital),
        dividend: round2(dividend),
        debt: round2(debt),
        net,
        projectedInterest: context.projectedInterest,
      },
      tips: tips.slice(0, 4),
    };
  }

  // ----------------------------------------------------------- question libre

  async ask(question: string): Promise<{ question: string; answer: string; provider: AiProviderInfo; sources: string[] }> {
    const data = await this.insights();
    if (this.llm.enabled) {
      const answer = await this.llm.complete(
        SYSTEM_PROMPT,
        `Question de l'administrateur : ${question}\n\nAgrégats disponibles :\n${JSON.stringify(data.metrics)}\n\n` +
          `Membres à risque : ${JSON.stringify(data.riskScores.slice(0, 5).map((row) => ({ code: row.memberCode, score: row.score, facteur: row.mainFactor })))}\n` +
          `Anomalies : ${JSON.stringify(data.anomalies.map((item) => item.title))}\n` +
          'Réponds directement à la question en t’appuyant sur ces données.',
      );
      if (answer) {
        return { question, answer, provider: this.llm.details, sources: ['agrégats', 'scores de risque', 'anomalies'] };
      }
    }
    return {
      question,
      answer: this.answerLocally(question, data),
      provider: { mode: 'local', name: 'Moteur analytique local', model: null },
      sources: ['agrégats', 'scores de risque', 'prévisions'],
    };
  }

  private answerLocally(question: string, data: AiInsights): string {
    const q = question
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
    const topRisk = data.riskScores.filter((row) => row.level === 'HIGH' || row.level === 'CRITICAL');
    const eur = formatCDF;

    if (/(risque|danger|defaut|impaye|retard)/.test(q)) {
      if (topRisk.length === 0) {
        return `Aucun membre n'est classé à risque élevé. Le score moyen du portefeuille est de ${data.metrics.averageRisk}/100 et ${data.metrics.anomalyCount} anomalie(s) seulement sont signalées.`;
      }
      const names = topRisk.slice(0, 4).map((row) => `${row.fullName} (${row.memberCode}, ${row.score}/100 — ${row.mainFactor})`).join(' ; ');
      return `${topRisk.length} membre(s) sont à surveiller : ${names}. Leur point commun principal est la régularité des cotisations et/ou le poids de la dette.`;
    }

    if (/(reclamation|plainte|litige|demande)/.test(q)) {
      return data.metrics.openClaims > 0
        ? `${data.metrics.openClaims} réclamation(s) sont ouvertes. Les plus sensibles concernent les cotisations non enregistrées et le calcul des dettes. Je recommande de les traiter avant la clôture pour éviter des contestations de parts.`
        : 'Aucune réclamation ouverte actuellement. Le climat de confiance est bon ; continuez à notifier les membres de leurs échéances.';
    }

    if (/(interet|benefice|rendement|dividende)/.test(q)) {
      return `La caisse a généré ${eur(data.metrics.totalInterest)} d'intérêts et devrait atteindre ${eur(data.metrics.projectedInterest)} à la clôture. Ces intérêts sont répartis au prorata de l'épargne de chaque membre, après déduction des dettes.`;
    }

    if (/(dette|pret|credit|emprunt|remboursement)/.test(q)) {
      return `L'encours actif des dettes est de ${eur(data.metrics.totalDebt)}, projeté à ${eur(data.metrics.projectedDebt)} à la clôture avec les intérêts composés de 10 %/mois. Les membres les plus endettés sont ceux dont le ratio dette/capital dépasse 150 %.`;
    }

    if (/(prevision|projection|cloture|fin|payout|part)/.test(q)) {
      return `À la clôture (mois 12), l'épargne projetée est de ${eur(data.metrics.projectedSavings)}, les intérêts de ${eur(data.metrics.projectedInterest)} et les dettes de ${eur(data.metrics.projectedDebt)}. La répartition nette estimée s'élève donc à ${eur(data.metrics.projectedPayout)}, avec une confiance de ${data.forecast.confidence} %.`;
    }

    if (/(membre|adherent|effectif|participation)/.test(q)) {
      return `La mutualité compte ${data.metrics.members} membres actifs. ${data.metrics.highRiskMembers} présentent un risque élevé ou critique, et ${data.metrics.members - data.metrics.highRiskMembers} sont dans une situation saine.`;
    }

    if (/(epargne|cotisation|collecte|versement)/.test(q)) {
      return `L'épargne collectée atteint ${eur(data.metrics.totalSavings)} au mois ${data.metrics.currentMonth}/12, soit ${data.metrics.projectedSavings > 0 ? Math.round((data.metrics.totalSavings / data.metrics.projectedSavings) * 100) : 0} % de la projection finale (${eur(data.metrics.projectedSavings)}).`;
    }

    return `${data.summary} Vous pouvez me demander des précisions sur les risques, les dettes, les intérêts, les réclamations ou la projection de clôture.`;
  }
}
