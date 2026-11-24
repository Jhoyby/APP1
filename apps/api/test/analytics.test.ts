import { describe, expect, it } from 'vitest';
import {
  clamp,
  computeRisk,
  detectSeriesAnomalies,
  forecastSeries,
  linearRegression,
  mean,
  stdDev,
} from '../src/ai/analytics';

describe('moteur analytique ECOFORCE', () => {
  it('calcule des statistiques descriptives robustes', () => {
    expect(mean([])).toBe(0);
    expect(mean([2, 4, 6])).toBe(4);
    expect(stdDev([2, 4, 6])).toBeCloseTo(1.633, 3);
    expect(stdDev([5])).toBe(0);
    expect(clamp(12, 0, 10)).toBe(10);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(Number.NaN, 0, 10)).toBe(0);
  });

  it('retrouve une tendance linéaire parfaite', () => {
    const model = linearRegression([
      { x: 1, y: 100 },
      { x: 2, y: 200 },
      { x: 3, y: 300 },
      { x: 4, y: 400 },
    ]);
    expect(model.slope).toBeCloseTo(100, 6);
    expect(model.intercept).toBeCloseTo(0, 6);
    expect(model.r2).toBeCloseTo(1, 6);
  });

  it('gère les séries trop courtes sans planter', () => {
    expect(linearRegression([]).slope).toBe(0);
    expect(linearRegression([{ x: 1, y: 42 }])).toEqual({ slope: 0, intercept: 42, r2: 0 });
  });

  it('projette une série croissante sur plusieurs périodes', () => {
    const projection = forecastSeries([100, 200, 300], 3);
    expect(projection).toHaveLength(3);
    expect(projection[0]).toBeGreaterThan(300);
    expect(projection[2]).toBeGreaterThan(projection[0]);
  });

  it('ne produit jamais de projection négative', () => {
    const projection = forecastSeries([900, 500, 100], 4);
    projection.forEach((value) => expect(value).toBeGreaterThanOrEqual(0));
    expect(forecastSeries([], 2)).toEqual([0, 0]);
    expect(forecastSeries([120], 2)).toEqual([120, 120]);
    expect(forecastSeries([120], 0)).toEqual([]);
  });

  it('détecte un pic aberrant de cotisation', () => {
    const anomalies = detectSeriesAnomalies([100, 105, 98, 102, 100, 900, 99], ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7']);
    expect(anomalies.length).toBeGreaterThan(0);
    expect(anomalies.some((anomaly) => anomaly.title.includes('M6'))).toBe(true);
  });

  it('ne signale aucune anomalie sur une série régulière', () => {
    expect(detectSeriesAnomalies([100, 100, 100, 100], ['M1', 'M2', 'M3', 'M4'])).toEqual([]);
  });

  it('classe un membre irrégulier et endetté comme risqué', () => {
    const risky = computeRisk({
      paidMonths: 2,
      elapsedMonths: 10,
      capital: 200,
      debt: 300,
      openClaims: 2,
      totalClaims: 3,
      missedLastMonth: true,
      missedPreviousMonth: true,
    });
    expect(risky.score).toBeGreaterThanOrEqual(55);
    expect(['HIGH', 'CRITICAL']).toContain(risky.level);
    expect(risky.factors).toHaveLength(4);
    expect(risky.factors.reduce((total, factor) => total + factor.points, 0)).toBeCloseTo(risky.score, 0);
  });

  it('classe un membre régulier comme sain', () => {
    const healthy = computeRisk({
      paidMonths: 12,
      elapsedMonths: 12,
      capital: 1_200,
      debt: 0,
      openClaims: 0,
      totalClaims: 0,
      missedLastMonth: false,
      missedPreviousMonth: false,
    });
    expect(healthy.score).toBe(0);
    expect(healthy.level).toBe('LOW');
  });

  it('borne le score de risque entre 0 et 100', () => {
    const extreme = computeRisk({
      paidMonths: 0,
      elapsedMonths: 0,
      capital: 0,
      debt: 10_000,
      openClaims: 9,
      totalClaims: 20,
      missedLastMonth: true,
      missedPreviousMonth: true,
    });
    expect(extreme.score).toBeLessThanOrEqual(100);
    expect(extreme.score).toBeGreaterThanOrEqual(0);
    expect(extreme.level).toBe('CRITICAL');
  });
});
