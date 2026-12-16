import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';
import type { ButtonSize, ButtonVariant } from './Button';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-white border border-accent hover:bg-accent-hover disabled:bg-accent/55 disabled:border-accent/55',
  secondary:
    'bg-surface text-ink border border-control hover:bg-subtle hover:border-ink/45 disabled:text-secondary/60 disabled:border-hairline',
  ghost:
    'bg-transparent text-secondary border border-transparent hover:text-ink hover:bg-subtle hover:border-hairline disabled:text-tertiary',
  danger: 'bg-danger text-white border border-danger hover:bg-danger-hover disabled:bg-danger/55',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-7 w-7',
  md: 'h-[34px] w-[34px]',
  lg: 'h-10 w-10',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  (
    {
      variant = 'ghost',
      size = 'md',
      loading = false,
      disabled,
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
          'inline-flex shrink-0 items-center justify-center rounded-sm transition-colors duration-100 disabled:cursor-not-allowed',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className,
        )}
        {...props}
      >
        {loading ? <Spinner size="sm" /> : children}
      </button>
    );
  },
);

IconButton.displayName = 'IconButton';
