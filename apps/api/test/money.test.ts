import { describe, expect, it } from 'vitest';
import { interestFor, prorataShare, rateToBps, roundHalfUpDiv, toCents } from '../src/common/money';

describe('Arithmétique monétaire (centimes entiers)', () => {
  it('convertit les montants sans perte de précision', () => {
    expect(toCents('133.10')).toBe(13310);
    expect(toCents('0,05')).toBe(5);
    expect(toCents(110)).toBe(11000);
    expect(toCents('1500')).toBe(150000);
    expect(() => toCents('10.999')).toThrow();
  });

  it('applique ROUND_HALF_UP', () => {
    expect(roundHalfUpDiv(1, 2)).toBe(1);
    expect(roundHalfUpDiv(5, 2)).toBe(3);
    expect(roundHalfUpDiv(1, 3)).toBe(0);
    expect(roundHalfUpDiv(2, 3)).toBe(1);
  });

  it('calcule les intérêts composés de 10 %', () => {
    expect(interestFor(10000, 1000)).toBe(1000); // 100 -> 10
    expect(interestFor(11000, 1000)).toBe(1100); // 110 -> 11
    expect(interestFor(12100, 1000)).toBe(1210); // 121 -> 12,10
    expect(interestFor(105, 1000)).toBe(11); // 1,05 -> 0,11 (demi centime arrondi haut)
  });

  it('répartit au prorata de l’épargne', () => {
    // 100 € / 400 € * 40 € d’intérêts = 10 €
    expect(prorataShare(10000, 40000, 4000)).toBe(1000);
    // 1/3 de 100 € = 33,33 €
    expect(prorataShare(10000, 30000, 10000)).toBe(3333);
    expect(prorataShare(0, 30000, 10000)).toBe(0);
  });

  it('convertit les taux en points de base', () => {
    expect(rateToBps('0.10')).toBe(1000);
    expect(rateToBps(0.1)).toBe(1000);
    expect(rateToBps('0.125')).toBe(1250);
  });
});
