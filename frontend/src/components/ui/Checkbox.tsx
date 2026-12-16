import { useId } from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface CheckboxProps {
  checked: boolean | 'indeterminate';
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  ariaLabel?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

export function Checkbox({
  checked,
  onCheckedChange,
  label,
  ariaLabel,
  description,
  disabled = false,
  id,
  className,
}: CheckboxProps) {
  const generatedId = useId();
  const checkboxId = id ?? generatedId;

  return (
    <div className={cn('inline-flex items-start gap-2.5', className)}>
      <CheckboxPrimitive.Root
        id={checkboxId}
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        className={cn(
          'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-control bg-surface transition-colors duration-100',
          'data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-white',
          'data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent data-[state=indeterminate]:text-white',
          'disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-60',
        )}
      >
        <CheckboxPrimitive.Indicator className="flex items-center justify-center">
          {checked === 'indeterminate' ? (
            <Minus size={11} strokeWidth={2.5} />
          ) : (
            <Check size={11} strokeWidth={2.5} />
          )}
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>

      {(label || description) && (
        <div className="flex flex-col">
          {label && (
            <label
              htmlFor={checkboxId}
              className={cn(
                'cursor-pointer text-table font-medium text-ink select-none',
                disabled && 'cursor-not-allowed text-secondary',
              )}
            >
              {label}
            </label>
          )}
          {description && <span className="text-caption text-secondary">{description}</span>}
        </div>
      )}
    </div>
  );
}
