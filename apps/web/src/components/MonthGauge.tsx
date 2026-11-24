import { Check, CircleDot } from 'lucide-react';

interface MonthGaugeProps {
  paidMonths: number;
  currentMonth?: number;
  progressPct?: number;
  compact?: boolean;
}

/** Jauge des 12 mois de l'exercice. */
export function MonthGauge({ paidMonths, currentMonth = 1, progressPct, compact = false }: MonthGaugeProps) {
  const paid = Math.max(0, Math.min(12, Number(paidMonths) || 0));
  const percent = progressPct ?? Math.round((paid / 12) * 100);
  return (
    <div className={`month-gauge ${compact ? 'month-gauge--compact' : ''}`}>
      <div className="month-gauge__months" aria-label={`${paid} mois payés sur 12`}>
        {Array.from({ length: 12 }, (_, index) => {
          const month = index + 1;
          const isPaid = month <= paid;
          const isCurrent = month === currentMonth && !isPaid;
          return (
            <div
              key={month}
              className={`month-gauge__month ${isPaid ? 'is-paid' : ''} ${isCurrent ? 'is-current' : ''}`}
              title={isPaid ? `Mois ${month} payé` : isCurrent ? `Mois ${month} en cours` : `Mois ${month} à venir`}
            >
              {isPaid ? <Check size={compact ? 12 : 15} strokeWidth={3} /> : isCurrent ? <CircleDot size={compact ? 11 : 14} /> : <span>{month}</span>}
            </div>
          );
        })}
      </div>
      {!compact && (
        <div className="month-gauge__footer">
          <span>
            <strong>{paid}/12</strong> mois cotisés
          </span>
          <span className="month-gauge__percent">{percent} % de l’exercice</span>
        </div>
      )}
    </div>
  );
}
