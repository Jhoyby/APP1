/**
 * Moteur analytique ECOFORCE — fonctions pures, déterministes et testables.
 *
 * Aucune dépendance externe : l'IA « locale » s'appuie sur des statistiques
 * robustes (régression linéaire, z-score, scoring pondéré) afin de fonctionner
 * hors ligne et sans clé API. Un fournisseur LLM peut enrichir la narration
 * lorsque AI_PROVIDER est configuré (voir llm.provider.ts).
 */

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type AnomalySeverity = 'low' | 'medium' | 'high';

export interface Anomaly {
  id: string;
  severity: AnomalySeverity;
  title: string;
  detail: string;
  metric?: number;
}

export interface RiskFactor {
  label: string;
  points: number;
  detail: string;
}

export interface RiskResult {
  score: number;
  level: RiskLevel;
  factors: RiskFactor[];
}

export interface RiskInput {
  paidMonths: number;
  elapsedMonths: number;
  capital: number;
  debt: number;
  openClaims: number;
  totalClaims: number;
  missedLastMonth: boolean;
  missedPreviousMonth: boolean;
}

export interface LinearModel {
  slope: number;
  intercept: number;
  r2: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const average = mean(values);
  const variance = values.reduce((total, value) => total + (value - average) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/** Régression linéaire des moindres carrés sur des points (x, y). */
export function linearRegression(points: Array<{ x: number; y: number }>): LinearModel {
  if (points.length < 2) {
    const only = points[0]?.y || 0;
    return { slope: 0, intercept: only, r2: 0 };
  }
  const n = points.length;
  const sumX = points.reduce((total, point) => total + point.x, 0);
  const sumY = points.reduce((total, point) => total + point.y, 0);
  const sumXY = points.reduce((total, point) => total + point.x * point.y, 0);
  const sumXX = points.reduce((total, point) => total + point.x * point.x, 0);
  const denominator = n * sumXX - sumX * sumX;
  if (denominator === 0) return { slope: 0, intercept: mean(points.map((point) => point.y)), r2: 0 };
  const slope = (n * sumXY - sumX * sumY) / denominator;
  const intercept = (sumY - slope * sumX) / n;

  const averageY = sumY / n;
  const ssTot = points.reduce((total, point) => total + (point.y - averageY) ** 2, 0);
  const ssRes = points.reduce((total, point) => total + (point.y - (slope * point.x + intercept)) ** 2, 0);
  const r2 = ssTot === 0 ? 1 : clamp(1 - ssRes / ssTot, 0, 1);
  return { slope, intercept, r2 };
}

/**
 * Projette `periods` valeurs futures à partir d'une série (indexée à partir de 1).
 * Retourne des valeurs positives, arrondies au centième.
 */
export function forecastSeries(values: number[], periods: number): number[] {
  if (periods <= 0) return [];
  if (values.length === 0) return Array.from({ length: periods }, () => 0);
  if (values.length === 1) return Array.from({ length: periods }, () => Math.max(0, values[0]));
  const model = linearRegression(values.map((value, index) => ({ x: index + 1, y: value })));
  const lastIndex = values.length;
  return Array.from({ length: periods }, (_, offset) => round2(Math.max(0, model.slope * (lastIndex + offset + 1) + model.intercept)));
}

/** Détecte les valeurs aberrantes d'une série via le z-score. */
export function detectSeriesAnomalies(values: number[], labels: string[], threshold = 1.8): Anomaly[] {
  const nonZero = values.filter((value) => value > 0);
  if (nonZero.length < 3) return [];
  const average = mean(nonZero);
  const deviation = stdDev(nonZero);
  if (deviation === 0) return [];

  const anomalies: Anomaly[] = [];
  values.forEach((value, index) => {
    if (value <= 0) return;
    const z = (value - average) / deviation;
    if (Math.abs(z) >= threshold) {
      anomalies.push({
        id: `series-${index + 1}`,
        severity: Math.abs(z) >= 2.5 ? 'high' : 'medium',
        title: `Écart de cotisation — ${labels[index] || `mois ${index + 1}`}`,
        detail: `${labels[index] || `Mois ${index + 1}`} : ${formatCDF(value)} contre une moyenne de ${formatCDF(average)} (${z > 0 ? '+' : ''}${round2(z)} σ).`,
        metric: value,
      });
    }
  });
  return anomalies;
}

/**
 * Score de risque 0–100 (plus élevé = plus risqué).
 * Pondérations : régularité 40, dette 30, réclamations 15, tendance 15.
 */
export function computeRisk(input: RiskInput): RiskResult {
  const elapsed = Math.max(1, input.elapsedMonths);
  const regularity = clamp(input.paidMonths / elapsed, 0, 1);
  const regularityPenalty = round2((1 - regularity) * 40);
  const ratio = input.capital > 0 ? input.debt / input.capital : input.debt > 0 ? 1 : 0;
  const debtPenalty = round2(clamp(ratio, 0, 1) * 30);
  const claimsPenalty = round2(Math.min(15, input.openClaims * 6 + Math.max(0, input.totalClaims - input.openClaims) * 2));
  const trendPenalty = input.missedLastMonth && input.missedPreviousMonth ? 15 : input.missedLastMonth ? 8 : 0;

  const factors: RiskFactor[] = [
    {
      label: 'Régularité des cotisations',
      points: regularityPenalty,
      detail: `${input.paidMonths}/${elapsed} mois couverts (${Math.round(regularity * 100)} %)`,
    },
    {
      label: 'Poids de la dette',
      points: debtPenalty,
      detail: input.capital > 0 ? `Dette = ${Math.round(ratio * 100)} % du capital` : 'Aucun capital constitué',
    },
    {
      label: 'Réclamations',
      points: claimsPenalty,
      detail: `${input.openClaims} ouverte(s) · ${input.totalClaims} au total`,
    },
    {
      label: 'Tendance récente',
      points: trendPenalty,
      detail: trendPenalty === 0 ? 'Cotisations à jour' : 'Retard sur les derniers mois',
    },
  ];

  const score = Math.round(clamp(factors.reduce((total, factor) => total + factor.points, 0), 0, 100));
  const level: RiskLevel = score >= 75 ? 'CRITICAL' : score >= 55 ? 'HIGH' : score >= 30 ? 'MEDIUM' : 'LOW';
  return { score, level, factors };
}

/** Montant lisible en francs congolais (FC). */
export function formatCDF(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'CDF',
    maximumFractionDigits: 0,
  }).format(safe);
}

/** Libellé court d'un mois de l'exercice. */
export function monthLabel(month: number): string {
  return `Mois ${month}`;
}
