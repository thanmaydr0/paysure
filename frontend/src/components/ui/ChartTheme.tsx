import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface ChartTooltipPayloadItem {
  name?: string;
  value?: string | number;
  color?: string;
}

export interface ChartTooltipProps {
  active?: boolean;
  label?: string;
  payload?: ChartTooltipPayloadItem[];
  formatValue?: (value: string | number, name?: string) => string;
}

export function ChartTooltip({ active, label, payload, formatValue }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-md border border-hairline bg-surface px-3 py-2 shadow-floating">
      {label && <p className="mb-1 text-caption font-medium text-ink">{label}</p>}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div
            key={`${entry.name ?? idx}`}
            className="flex items-center justify-between gap-4 text-caption"
          >
            <span className="inline-flex items-center gap-1.5 text-secondary">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? '#0F5C54' }}
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-mono font-medium tabular-nums text-ink">
              {entry.value !== undefined
                ? formatValue
                  ? formatValue(entry.value, entry.name)
                  : String(entry.value)
                : '—'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChartLegend({
  items,
  className,
}: {
  items: Array<{ label: string; color: string; value?: ReactNode }>;
  className?: string;
}) {
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption', className)}>
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5 text-secondary">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: item.color }}
          />
          <span>{item.label}</span>
          {item.value !== undefined && (
            <span className="font-mono tabular-nums text-ink">{item.value}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
