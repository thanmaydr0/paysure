import type { ReactNode } from 'react';
import { Inbox, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-hairline bg-subtle text-secondary">
        <Icon size={20} strokeWidth={1.5} aria-hidden="true" />
      </div>
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-md text-table text-secondary">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
