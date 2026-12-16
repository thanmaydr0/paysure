import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useFormFieldControlProps } from './form-field-context';
import { Tooltip } from './Tooltip';

const EMPTY_SENTINEL = '__PAYSURE_EMPTY__';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  disabledReason?: string;
}

export interface SelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  id?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  className?: string;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder = 'Select an option',
  disabled = false,
  invalid,
  id,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  className,
}: SelectProps) {
  const fieldProps = useFormFieldControlProps(id, ariaDescribedBy, invalid);
  const hasError = Boolean(fieldProps['aria-invalid']);
  const mappedValue = value === '' ? EMPTY_SENTINEL : value;

  return (
    <SelectPrimitive.Root
      value={mappedValue}
      onValueChange={(next) => onValueChange(next === EMPTY_SENTINEL ? '' : next)}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        id={fieldProps.id}
        aria-label={ariaLabel}
        aria-describedby={fieldProps['aria-describedby']}
        aria-invalid={fieldProps['aria-invalid']}
        className={cn(
          'inline-flex h-[34px] w-full items-center justify-between gap-2 rounded-sm border bg-surface px-2.5 text-left text-table text-ink transition-colors duration-100 focus:border-accent data-[placeholder]:text-secondary/80 disabled:cursor-not-allowed disabled:bg-subtle disabled:text-secondary',
          hasError ? 'border-danger' : 'border-control',
          className,
        )}
      >
        <span className="truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown size={15} strokeWidth={1.5} className="shrink-0 text-secondary" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="animate-layer-in z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border border-hairline bg-surface shadow-floating"
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((option) => {
              const itemValue = option.value === '' ? EMPTY_SENTINEL : option.value;
              const itemNode = (
                <SelectPrimitive.Item
                  key={itemValue}
                  value={itemValue}
                  disabled={option.disabled}
                  className="relative flex cursor-pointer select-none items-center justify-between gap-2 rounded-sm py-1.5 pl-7 pr-2.5 text-table text-ink outline-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-55 data-[highlighted]:bg-subtle data-[state=checked]:font-medium data-[state=checked]:text-accent"
                >
                  <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                    <SelectPrimitive.ItemIndicator>
                      <Check size={14} strokeWidth={2} className="text-accent" />
                    </SelectPrimitive.ItemIndicator>
                  </span>
                  <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                  {option.disabled && option.disabledReason && (
                    <span className="text-caption text-tertiary">{option.disabledReason}</span>
                  )}
                </SelectPrimitive.Item>
              );

              if (option.disabled && option.disabledReason) {
                return (
                  <Tooltip key={itemValue} content={option.disabledReason} side="left">
                    {itemNode}
                  </Tooltip>
                );
              }
              return itemNode;
            })}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
