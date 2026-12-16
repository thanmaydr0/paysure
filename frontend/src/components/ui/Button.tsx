import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-white border border-accent hover:bg-accent-hover hover:border-accent-hover disabled:bg-accent/55 disabled:border-accent/55',
  secondary:
    'bg-surface text-ink border border-control hover:bg-subtle hover:border-ink/45 disabled:text-secondary/60 disabled:border-hairline disabled:bg-subtle',
  ghost:
    'bg-transparent text-ink border border-transparent hover:bg-subtle hover:border-hairline disabled:text-secondary/50 disabled:hover:bg-transparent',
  danger:
    'bg-danger text-white border border-danger hover:bg-danger-hover hover:border-danger-hover disabled:bg-danger/55 disabled:border-danger/55',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-7 px-2.5 text-caption',
  md: 'h-[34px] px-3 text-table',
  lg: 'h-10 px-4 text-base',
};

const INNER_GAP_CLASSES: Record<ButtonSize, string> = {
  sm: 'gap-1.5',
  md: 'gap-1.5',
  lg: 'gap-2',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      leftIcon,
      rightIcon,
      className,
      children,
      type = 'button',
      ...props
    },
    ref,
  ) => {
    const isDisabled = Boolean(disabled || loading);

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={cn(
          'inline-grid place-items-center rounded-sm font-medium transition-colors duration-100 select-none disabled:cursor-not-allowed whitespace-nowrap',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className,
        )}
        {...props}
      >
        <span
          className={cn(
            'col-start-1 row-start-1 inline-flex items-center justify-center',
            INNER_GAP_CLASSES[size],
            loading && 'opacity-0',
          )}
        >
          {leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
          <span>{children}</span>
          {rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
        </span>
        {loading && (
          <span className="col-start-1 row-start-1 inline-flex items-center justify-center">
            <Spinner size="sm" />
          </span>
        )}
      </button>
    );
  },
);

Button.displayName = 'Button';
