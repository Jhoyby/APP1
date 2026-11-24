/**
 * Arithmétique monétaire stricte : toutes les opérations se font en centiers (INTEGER).
 * Aucun float n'est utilisé pour stocker ou calculer un montant.
 */

export function toCents(value: number | string): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Montant invalide');
    const cents = Math.round(value * 100);
    if (!Number.isSafeInteger(cents)) throw new Error('Montant trop élevé');
    return cents;
  }
  const clean = value.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) throw new Error(`Montant invalide: ${value}`);
  const negative = clean.startsWith('-');
  const [whole, fraction = ''] = clean.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw new Error('Montant trop élevé');
  return negative ? -cents : cents;
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

export function formatCents(cents: number, currency = 'FC'): string {
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  return `${sign}${Math.floor(absolute / 100).toLocaleString('fr-FR')},${String(absolute % 100).padStart(2, '0')} ${currency}`;
}

export function formatCDF(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('fr-CD', { style: 'currency', currency: 'CDF' }).format(safe);
}

/** Division avec arrondi ROUND_HALF_UP, entièrement en BigInt. */
export function roundHalfUpDiv(numerator: bigint | number, denominator: bigint | number): number {
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  if (d === 0n) throw new Error('Division par zéro');
  const negative = (n < 0n) !== (d < 0n);
  const a = n < 0n ? -n : n;
  const b = d < 0n ? -d : d;
  const result = (2n * a + b) / (2n * b);
  return Number(negative ? -result : result);
}

/** Intérêt d'un mois : balance * taux (en points de base) arrondi au centime près. */
export function interestFor(cents: number, rateBps: number): number {
  return roundHalfUpDiv(cents * rateBps, 10_000);
}

/** Part proportionnelle d'un membre dans un pool, arrondie au centime près. */
export function prorataShare(memberCents: number, totalCents: number, poolCents: number): number {
  if (totalCents <= 0 || poolCents <= 0 || memberCents <= 0) return 0;
  return roundHalfUpDiv(BigInt(memberCents) * BigInt(poolCents), BigInt(totalCents));
}

export function sumCents(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

/** Conversion d'un taux décimal ("0.10") en points de base (1000). */
export function rateToBps(rate: string | number): number {
  const text = typeof rate === 'number' ? rate.toFixed(4) : rate;
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`Taux invalide: ${rate}`);
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 10_000 + Number(fraction.padEnd(4, '0').slice(0, 4));
}
