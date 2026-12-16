import { useId } from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '@/lib/cn';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  className?: string;
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  className,
}: SwitchProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;

  return (
    <div className={cn('inline-flex items-start gap-2.5', className)}>
      <SwitchPrimitive.Root
        id={switchId}
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onCheckedChange={onCheckedChange}
        className={cn(
          'relative mt-0.5 inline-flex h-[18px] w-[32px] shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-100',
          'border-control bg-control/60 data-[state=checked]:border-accent data-[state=checked]:bg-accent',
          'disabled:cursor-not-allowed disabled:opacity-55',
        )}
      >
        <SwitchPrimitive.Thumb
          className={cn(
            'pointer-events-none block h-3.5 w-3.5 rounded-full bg-surface shadow-sm transition-transform duration-100',
            'translate-x-[1px] data-[state=checked]:translate-x-[15px]',
          )}
        />
      </SwitchPrimitive.Root>

      {(label || description) && (
        <div className="flex flex-col">
          {label && (
            <label
              htmlFor={switchId}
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
