import { cn } from '@/lib/cn';
import { formatINR, formatINRCompact } from '@/lib/format';
import { Tooltip } from './Tooltip';

export interface MoneyTextProps {
  value: string | number | null | undefined;
  /** Compact shorthand (e.g. ₹2.64 L) for tight cards; always exposes exact INR in a tooltip. */
  compact?: boolean;
  /** Hide ".00" only in compact KPI contexts when fractional paise are zero. */
  hideZeroDecimals?: boolean;
  className?: string;
}

export function MoneyText({
  value,
  compact = false,
  hideZeroDecimals = false,
  className,
}: MoneyTextProps) {
  const exact = formatINR(value);
  if (!compact) {
    return (
      <span className={cn('font-mono tabular-nums', className)}>
        {formatINR(value, { hideZeroDecimals })}
      </span>
    );
  }

  const display = formatINRCompact(value);
  if (display === exact || exact === '—') {
    return <span className={cn('font-mono tabular-nums', className)}>{display}</span>;
  }

  return (
    <Tooltip content={<span className="font-mono tabular-nums">{exact}</span>}>
      <span
        tabIndex={0}
        title={exact}
        aria-label={`${display} (${exact})`}
        className={cn(
          'inline-block cursor-help border-b border-dotted border-control font-mono tabular-nums',
          className,
        )}
      >
        {display}
      </span>
    </Tooltip>
  );
}
