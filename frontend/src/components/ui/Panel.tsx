import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface PanelProps {
  title?: string;
  description?: string;
  actions?: ReactNode;
  noPadding?: boolean;
  children: ReactNode;
  className?: string;
}

export function Panel({
  title,
  description,
  actions,
  noPadding = false,
  children,
  className,
}: PanelProps) {
  const hasHeader = Boolean(title || description || actions);

  return (
    <section className={cn('rounded-md border border-hairline bg-surface', className)}>
      {hasHeader && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-3.5">
          <div className="min-w-0">
            {title && <h2 className="text-section font-semibold text-ink">{title}</h2>}
            {description && <p className="mt-0.5 text-caption text-secondary">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(!noPadding && 'p-5')}>{children}</div>
    </section>
  );
}
