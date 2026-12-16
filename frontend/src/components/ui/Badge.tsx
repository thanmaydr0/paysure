import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import type { SemanticTone } from './badge-utils';

const DOT_CLASSES: Record<SemanticTone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
  info: 'bg-info',
  neutral: 'bg-tertiary',
  accent: 'bg-accent',
};

const TEXT_CLASSES: Record<SemanticTone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  danger: 'text-danger',
  info: 'text-info',
  neutral: 'text-secondary',
  accent: 'text-accent',
};

const BADGE_CLASSES: Record<SemanticTone, string> = {
  ok: 'bg-ok-tint text-ok border-ok-border',
  warn: 'bg-warn-tint text-warn border-warn-border',
  danger: 'bg-danger-tint text-danger border-danger-border',
  info: 'bg-info-tint text-info border-info-border',
  neutral: 'bg-subtle text-secondary border-hairline',
  accent: 'bg-accent-tint text-accent border-accent-border',
};

export interface StatusDotProps {
  tone?: SemanticTone;
  label: string;
  bordered?: boolean;
  className?: string;
}

export function StatusDot({
  tone = 'neutral',
  label,
  bordered = false,
  className,
}: StatusDotProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap text-table font-medium',
        bordered && 'rounded-sm border border-hairline bg-surface px-2 py-0.5 text-caption',
        TEXT_CLASSES[tone],
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn('h-1.5 w-1.5 shrink-0 rounded-full', DOT_CLASSES[tone])}
      />
      <span>{label}</span>
    </span>
  );
}

export interface BadgeProps {
  tone?: SemanticTone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-2 py-0.5 text-caption font-medium',
        BADGE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
