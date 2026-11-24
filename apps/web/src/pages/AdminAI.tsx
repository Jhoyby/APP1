import {
  AlertTriangle,
  BrainCircuit,
  Gauge,
  Lightbulb,
  MessageSquare,
  Printer,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { StatCard } from '../components/StatCard';
import { Alert } from '../components/Toast';
import type { AiAnomaly, AiAskResponse, AiInsights, AiInsightTone, AiMemberRisk, AiRiskLevel } from '../types';
import { formatDateTime, formatCDF } from '../utils/format';
import { printDocument, tableHtml, type PrintRow } from '../utils/print';

const RISK_LABELS: Record<AiRiskLevel, string> = {
  LOW: 'Faible',
  MEDIUM: 'Modéré',
  HIGH: 'Élevé',
  CRITICAL: 'Critique',
};

const RISK_TONES: Record<AiRiskLevel, 'success' | 'warning' | 'danger' | 'info'> = {
  LOW: 'success',
  MEDIUM: 'warning',
  HIGH: 'danger',
  CRITICAL: 'danger',
};

const TONE_ICONS: Record<AiInsightTone, typeof Sparkles> = {
  success: Sparkles,
  warning: AlertTriangle,
  danger: ShieldAlert,
  info: BrainCircuit,
  neutral: Gauge,
};

const PRIORITY_LABELS: Record<string, string> = {
  high: 'Priorité haute',
  medium: 'Priorité moyenne',
  low: 'Priorité basse',
};

const PRIORITY_TONES: Record<string, 'danger' | 'warning' | 'success'> = {
  high: 'danger',
  medium: 'warning',
  low: 'success',
};

const SEVERITY_LABELS: Record<AiAnomaly['severity'], string> = {
  high: 'Critique',
  medium: 'À vérifier',
  low: 'Mineure',
};

const SUGGESTED_QUESTIONS = [
  'Quels membres présentent le plus de risque ?',
  'Quelle est la projection de clôture ?',
  'Comment évoluent les réclamations ?',
  'Quel est le poids des dettes ?',
];

export function AdminAI() {
  const [data, setData] = useState<AiInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<AiAskResponse | null>(null);
  const [askError, setAskError] = useState('');

  const load = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setError('');
    try {
      setData(await api.get<AiInsights>(`/api/admin/ai/insights${force ? '?refresh=1' : ''}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitQuestion = async (text?: string) => {
    const value = (text ?? question).trim();
    if (value.length < 3) {
      setAskError('Saisissez une question d’au moins 3 caractères.');
      return;
    }
    setAsking(true);
    setAskError('');
    setQuestion(value);
    try {
      setAnswer(await api.post<AiAskResponse>('/api/admin/ai/ask', { question: value }));
    } catch (err) {
      setAskError(errorMessage(err));
    } finally {
      setAsking(false);
    }
  };

  if (loading) {
    return (
      <div className="loading-state">
        <div className="skeleton skeleton--hero" />
        <div className="skeleton-grid">{[0, 1, 2, 3].map((index) => <div key={index} className="skeleton skeleton--stat" />)}</div>
        <div className="skeleton skeleton--wide" />
        <p>Analyse des données en cours…</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <Alert variant="error" title="Analyse indisponible" action={<button className="btn btn--ghost btn--sm" onClick={() => void load()}><RefreshCw size={15} /> Réessayer</button>}>
        {error}
      </Alert>
    );
  }

  if (!data) return null;

  const { metrics, forecast } = data;
  const chartMax = Math.max(1, ...forecast.months.map((month) => Math.max(month.actual || 0, month.projected || 0)));
  const topRisks = data.riskScores.slice(0, 8);

  const printInsights = () => {
    const body = [
      `<p class="print-summary">${data.summary}</p>`,
      '<h2>Indicateurs</h2>' + tableHtml(['Indicateur', 'Valeur'], Object.entries(data.metrics).map(([key, value]) => [key, String(value)] as PrintRow)),
      '<h2>Scores de risque</h2>' + tableHtml(
        ['Code', 'Membre', 'Score', 'Niveau', 'Facteur principal', 'Capital', 'Dette'],
        data.riskScores.map((row) => [
          { text: row.memberCode },
          { text: row.fullName },
          { text: String(row.score), alignRight: true },
          row.level,
          row.mainFactor,
          { text: formatCDF(row.capital), alignRight: true },
          { text: formatCDF(row.debt), alignRight: true },
        ] as PrintRow),
      ),
      '<h2>Anomalies</h2>' + tableHtml(['Sévérité', 'Titre', 'Détail'], data.anomalies.map((row) => [row.severity, row.title, row.detail])),
      '<h2>Recommandations</h2>' + tableHtml(['Priorité', 'Titre', 'Détail'], data.recommendations.map((row) => [row.priority, row.title, row.detail])),
      '<h2>Points forts</h2>' + tableHtml(['Titre', 'Détail'], data.highlights.map((row) => [row.title, row.detail])),
    ].join('');
    printDocument(`Analyse ECOFORCE — ${data.cycle.name}`, `<h1>Analyse ${data.cycle.name}</h1>${body}`);
  };

  return (
    <div className="page-stack">
      {error && <Alert variant="warning" title="Analyse partielle">{error}</Alert>}

      <section className="hero-card hero-card--admin">
        <div className="hero-card__content">
          <span className="hero-card__eyebrow"><BrainCircuit size={15} /> Intelligence analytique · {data.cycle.name}</span>
          <h2>Lecture intelligente de la mutualité</h2>
          <p className="ai-summary">{data.summary}</p>
          <div className="hero-card__meta">
            <span><Gauge size={15} /> {metrics.members} membres · mois {metrics.currentMonth}/12</span>
            <span><Sparkles size={15} /> {data.provider.mode === 'llm' ? `Analyse enrichie (${data.provider.model})` : 'Moteur analytique local'}</span>
          </div>
        </div>
        <div className="ai-hero__actions">
          <span className="ai-provider">
            <span className={`ai-provider__dot ${data.provider.mode === 'llm' ? 'is-llm' : ''}`} />
            {data.provider.mode === 'llm' ? 'LLM connecté' : 'Mode local'}
          </span>
          <button type="button" className="btn btn--ghost btn--sm" onClick={printInsights}>
            <Printer size={15} /> Imprimer les insights
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void load(true)} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'spin' : undefined} /> {refreshing ? 'Recalcul…' : 'Actualiser'}
          </button>
          <small className="ai-generated">Calculé le {formatDateTime(data.generatedAt)}</small>
        </div>
      </section>

      <div className="stats-grid">
        <StatCard label="Épargne projetée" value={formatCDF(metrics.projectedSavings)} hint={`${formatCDF(metrics.totalSavings)} collectés`} icon={<TrendingUp size={20} />} tone="green" />
        <StatCard label="Intérêts projetés" value={formatCDF(metrics.projectedInterest)} hint={`${formatCDF(metrics.totalInterest)} générés`} icon={<Sparkles size={20} />} tone="blue" />
        <StatCard label="Score de risque moyen" value={`${metrics.averageRisk}/100`} hint={`${metrics.highRiskMembers} membre(s) à risque`} icon={<Gauge size={20} />} tone={metrics.highRiskMembers > 0 ? 'amber' : 'green'} />
        <StatCard label="Anomalies détectées" value={String(metrics.anomalyCount)} hint={`${metrics.openClaims} réclamation(s) ouverte(s)`} icon={<AlertTriangle size={20} />} tone={metrics.anomalyCount > 0 ? 'rose' : 'slate'} />
      </div>

      <Card
        title="Prévision de clôture"
        subtitle={forecast.method}
        icon={<TrendingUp size={19} />}
        actions={<span className="pill pill--soft">Confiance {forecast.confidence} %</span>}
      >
        <div className="ai-chart" role="img" aria-label="Cotisations réelles et projection mensuelle">
          {forecast.months.map((month) => {
            const actual = month.actual ?? 0;
            const projected = month.projected ?? 0;
            return (
              <div key={month.month} className="ai-chart__col">
                <div className="ai-chart__bars">
                  {month.actual != null && (
                    <span
                      className="ai-chart__bar ai-chart__bar--actual"
                      style={{ height: `${Math.max(2, (actual / chartMax) * 100)}%` }}
                      title={`${month.label} : ${formatCDF(actual)}`}
                    />
                  )}
                  {month.projected != null && (
                    <span
                      className="ai-chart__bar ai-chart__bar--projected"
                      style={{ height: `${Math.max(2, (projected / chartMax) * 100)}%` }}
                      title={`${month.label} (projection) : ${formatCDF(projected)}`}
                    />
                  )}
                </div>
                <span className="ai-chart__label">{month.month}</span>
              </div>
            );
          })}
        </div>
        <div className="ai-chart__legend">
          <span><i className="ai-chart__key ai-chart__key--actual" /> Réalisé</span>
          <span><i className="ai-chart__key ai-chart__key--projected" /> Projection</span>
        </div>
        <div className="detail-list">
          <div><span>Épargne à la clôture</span><strong>{formatCDF(forecast.projectedSavings)}</strong></div>
          <div><span>Intérêts à répartir</span><strong>{formatCDF(forecast.projectedInterest)}</strong></div>
          <div><span>Dettes projetées</span><strong className="text-rose">− {formatCDF(forecast.projectedDebt)}</strong></div>
          <div><span>Part nette collective</span><strong className="text-green">{formatCDF(forecast.projectedPayout)}</strong></div>
        </div>
      </Card>

      <Card
        title="Scores de risque des membres"
        subtitle="0 = situation saine · 100 = risque critique"
        icon={<ShieldAlert size={19} />}
        actions={<span className="pill pill--soft">{data.riskScores.length} membres analysés</span>}
      >
        {data.riskScores.length === 0 ? (
          <EmptyState icon={<ShieldAlert size={24} />} title="Aucun membre à analyser" description="Les scores apparaîtront dès que des cotisations seront enregistrées." />
        ) : (
          <div className="table-responsive">
            <table className="data-table data-table--striped">
              <thead>
                <tr>
                  <th>Membre</th>
                  <th>Score</th>
                  <th>Niveau</th>
                  <th className="text-right">Mois payés</th>
                  <th className="text-right">Capital</th>
                  <th className="text-right">Dette</th>
                  <th>Facteur principal</th>
                </tr>
              </thead>
              <tbody>
                {topRisks.map((row: AiMemberRisk) => (
                  <tr key={row.userId}>
                    <td>
                      <strong>{row.fullName}</strong>
                      <small className="table-sub">{row.memberCode}</small>
                    </td>
                    <td>
                      <div className="ai-score">
                        <span className="ai-score__value">{row.score}</span>
                        <span className="ai-score__track"><span className="ai-score__fill" style={{ width: `${Math.min(100, row.score)}%` }} /></span>
                      </div>
                    </td>
                    <td><span className={`badge badge--${RISK_TONES[row.level]}`}>{RISK_LABELS[row.level]}</span></td>
                    <td className="text-right">{row.paidMonths}/12</td>
                    <td className="text-right">{formatCDF(row.capital)}</td>
                    <td className="text-right">{formatCDF(row.debt)}</td>
                    <td className="muted">{row.mainFactor}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="two-column">
        <Card title="Signaux détectés" subtitle="Anomalies statistiques et alertes de gestion" icon={<AlertTriangle size={19} />} actions={<span className="badge badge--neutral">{data.anomalies.length}</span>}>
          {data.anomalies.length === 0 ? (
            <EmptyState icon={<Sparkles size={24} />} title="Aucune anomalie" description="Les cotisations, dettes et réclamations suivent une tendance normale." />
          ) : (
            <div className="ai-tips">
              {data.anomalies.map((anomaly) => (
                <div key={anomaly.id} className={`ai-tip ai-tip--${anomaly.severity === 'high' ? 'danger' : anomaly.severity === 'medium' ? 'warning' : 'info'}`}>
                  <AlertTriangle size={17} className="ai-tip__icon" />
                  <div>
                    <strong>{anomaly.title}</strong>
                    <p>{anomaly.detail}</p>
                    <span className={`badge badge--${anomaly.severity === 'high' ? 'danger' : anomaly.severity === 'medium' ? 'warning' : 'info'}`}>{SEVERITY_LABELS[anomaly.severity]}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Recommandations" subtitle="Actions prioritaires proposées par l’analyse" icon={<Lightbulb size={19} />}>
          {data.recommendations.length === 0 ? (
            <EmptyState icon={<Lightbulb size={24} />} title="Aucune action requise" description="Les indicateurs sont sains pour le moment." />
          ) : (
            <div className="ai-tips">
              {data.recommendations.map((recommendation) => (
                <div key={recommendation.title} className={`ai-tip ai-tip--${PRIORITY_TONES[recommendation.priority]}`}>
                  <Lightbulb size={17} className="ai-tip__icon" />
                  <div>
                    <strong>{recommendation.title}</strong>
                    <p>{recommendation.detail}</p>
                    <span className={`badge badge--${PRIORITY_TONES[recommendation.priority]}`}>{PRIORITY_LABELS[recommendation.priority]}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card title="Interroger l’analyse" subtitle="Posez une question sur les données agrégées de la mutualité" icon={<MessageSquare size={19} />}>
        <div className="ai-highlights">
          {data.highlights.map((highlight) => {
            const Icon = TONE_ICONS[highlight.tone];
            return (
              <div key={highlight.title} className={`ai-highlight ai-highlight--${highlight.tone}`}>
                <Icon size={17} />
                <div>
                  <strong>{highlight.title}</strong>
                  <p>{highlight.detail}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="ai-suggestions">
          {SUGGESTED_QUESTIONS.map((item) => (
            <button key={item} type="button" className="ai-suggestion" onClick={() => void submitQuestion(item)} disabled={asking}>
              {item}
            </button>
          ))}
        </div>

        <form
          className="ai-ask"
          onSubmit={(event) => {
            event.preventDefault();
            void submitQuestion();
          }}
        >
          <label className="field">
            <span>Votre question</span>
            <input
              type="text"
              value={question}
              maxLength={500}
              placeholder="Ex. : quels membres faut-il relancer en priorité ?"
              onChange={(event) => setQuestion(event.target.value)}
            />
          </label>
          <button type="submit" className="btn btn--primary" disabled={asking}>
            <Send size={16} /> {asking ? 'Analyse…' : 'Demander'}
          </button>
        </form>

        {askError && <Alert variant="error">{askError}</Alert>}

        {answer && (
          <div className="ai-answer">
            <div className="ai-answer__head">
              <strong>{answer.question}</strong>
              <span className={`badge badge--${answer.provider.mode === 'llm' ? 'info' : 'neutral'}`}>
                {answer.provider.mode === 'llm' ? 'LLM' : 'Moteur local'}
              </span>
            </div>
            <p>{answer.answer}</p>
            <small>Sources : {answer.sources.join(' · ')}</small>
          </div>
        )}
      </Card>
    </div>
  );
}
