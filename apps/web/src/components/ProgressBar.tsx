interface ProgressBarProps {
  value: number;
  tone?: 'green' | 'amber' | 'rose' | 'blue';
  label?: string;
  showValue?: boolean;
  size?: 'sm' | 'md';
}

export function ProgressBar({ value, tone = 'green', label, showValue = true, size = 'md' }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={`progress ${size === 'sm' ? 'progress--sm' : ''}`}>
      {(label || showValue) && (
        <div className="progress__meta">
          {label && <span>{label}</span>}
          {showValue && <strong>{Math.round(clamped)} %</strong>}
        </div>
      )}
      <div
        className={`progress__track progress__track--${tone}`}
        role="progressbar"
        aria-valuenow={Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || 'Progression'}
      >
        <span className="progress__fill" style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}
