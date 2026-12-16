import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface KeyValueItem {
  label: string;
  value: ReactNode;
  mono?: boolean;
  fullWidth?: boolean;
}

export interface KeyValueProps {
  items: KeyValueItem[];
  columns?: 1 | 2;
  className?: string;
}

export function KeyValue({ items, columns = 2, className }: KeyValueProps) {
  return (
    <dl
      className={cn(
        'grid grid-cols-1 divide-y divide-hairline sm:divide-y-0',
        columns === 2 && 'sm:grid-cols-2 sm:gap-x-8',
        className,
      )}
    >
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            'flex flex-col gap-1 py-2.5 sm:border-b sm:border-hairline',
            item.fullWidth && columns === 2 && 'sm:col-span-2',
          )}
        >
          <dt className="text-caption font-medium text-secondary">{item.label}</dt>
          <dd className={cn('text-table text-ink', item.mono && 'font-mono tabular-nums')}>
            {item.value ?? '—'}
          </dd>
        </div>
      ))}
    </dl>
  );
}
