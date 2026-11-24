import { ArrowUpRight, CalendarClock, TrendingUp } from 'lucide-react';
import type { Debt } from '../types';
import { formatDate, formatCDF } from '../utils/format';

interface DebtCardProps {
  debt: Debt;
}

export function DebtCard({ debt }: DebtCardProps) {
  const isActive = debt.status === 'ACTIVE';
  const growth = isActive ? Math.max(0, debt.nextMonthAmount - debt.balance) : 0;

  return (
    <article className={`debt-card ${isActive ? 'debt-card--active' : 'debt-card--closed'}`}>
      <div className="debt-card__header">
        <div>
          <span className={`badge badge--${isActive ? 'warning' : 'neutral'}`}>
            {isActive ? 'En cours' : debt.status === 'PAID_OFF' ? 'Soldée' : 'Déduite à la clôture'}
          </span>
          <p className="debt-card__date">Octroyée le {formatDate(debt.createdAt)}</p>
        </div>
        <span className="debt-card__principal">Emprunt initial : {formatCDF(debt.initialPrincipal)}</span>
      </div>

      <div className="debt-card__grid">
        <div>
          <span className="muted-label">Solde actuel</span>
          <strong className="debt-card__balance">{formatCDF(debt.balance)}</strong>
        </div>
        <div>
          <span className="muted-label">Intérêts cumulés</span>
          <strong>{formatCDF(debt.accruedInterest)}</strong>
        </div>
        <div>
          <span className="muted-label">Dernière capitalisation</span>
          <strong>{formatDate(debt.lastCompoundedAt)}</strong>
        </div>
      </div>

      {isActive && (
        <div className="debt-card__simulation">
          <div className="debt-card__simulation-title">
            <TrendingUp size={16} />
            <span>Si rien n’est payé le mois prochain</span>
          </div>
          <div className="debt-card__simulation-values">
            <div>
              <span className="muted-label">Intérêts (+10 %)</span>
              <strong className="text-rose">+ {formatCDF(debt.nextMonthInterest)}</strong>
            </div>
            <ArrowUpRight size={18} className="text-rose" />
            <div>
              <span className="muted-label">Nouveau solde estimé</span>
              <strong className="debt-card__projection">{formatCDF(debt.nextMonthAmount)}</strong>
            </div>
          </div>
          <p className="debt-card__note">
            <CalendarClock size={14} /> Soit une progression de {formatCDF(growth)} par rapport au solde actuel.
          </p>
        </div>
      )}
      {debt.monthsCompounded && <p className="debt-card__period">Dernière période capitalisée : {debt.monthsCompounded}</p>}
    </article>
  );
}
