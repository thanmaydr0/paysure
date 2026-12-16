import {
  forwardRef,
  useEffect,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
} from 'react';
import { cn } from '@/lib/cn';
import { formatCurrencyInputDisplay, normalizeCurrencyInput } from '@/lib/format';
import { useFormFieldControlProps } from './form-field-context';

export interface CurrencyInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange' | 'defaultValue'
> {
  value: string;
  onValueChange: (cleanDecimal: string) => void;
  invalid?: boolean;
  align?: 'left' | 'right';
}

export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(
  (
    {
      value,
      onValueChange,
      onBlur,
      invalid,
      align = 'left',
      className,
      id,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      disabled,
      placeholder = '0.00',
      ...props
    },
    ref,
  ) => {
    const explicitInvalid =
      invalid ??
      (ariaInvalid !== undefined ? ariaInvalid === true || ariaInvalid === 'true' : undefined);
    const fieldProps = useFormFieldControlProps(id, ariaDescribedBy, explicitInvalid);
    const hasError = Boolean(fieldProps['aria-invalid']);

    const [displayValue, setDisplayValue] = useState(() => formatCurrencyInputDisplay(value));

    useEffect(() => {
      const normalizedCurrent = normalizeCurrencyInput(displayValue);
      if (value !== normalizedCurrent) {
        setDisplayValue(formatCurrencyInputDisplay(value));
      }
      // Only resync when external value changes
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    function handleChange(event: ChangeEvent<HTMLInputElement>) {
      const clean = normalizeCurrencyInput(event.target.value);
      setDisplayValue(formatCurrencyInputDisplay(clean));
      onValueChange(clean);
    }

    function handleBlur(event: FocusEvent<HTMLInputElement>) {
      if (value) {
        const clean = normalizeCurrencyInput(value);
        if (clean) {
          const [intPart = '0', fracPart] = clean.split('.');
          const padded = `${intPart}.${(fracPart ?? '').padEnd(2, '0')}`;
          setDisplayValue(formatCurrencyInputDisplay(padded));
          if (padded !== value) {
            onValueChange(padded);
          }
        }
      }
      onBlur?.(event);
    }

    return (
      <div
        className={cn(
          'flex h-[34px] w-full items-stretch overflow-hidden rounded-sm border bg-surface transition-colors duration-100 focus-within:border-accent',
          hasError ? 'border-danger focus-within:border-danger' : 'border-control',
          disabled && 'cursor-not-allowed bg-subtle text-secondary opacity-80',
          className,
        )}
      >
        <span
          aria-hidden="true"
          className="inline-flex items-center border-r border-hairline bg-subtle px-2.5 font-mono text-table font-medium text-secondary select-none"
        >
          ₹
        </span>
        <input
          ref={ref}
          id={fieldProps.id}
          type="text"
          inputMode="decimal"
          value={displayValue}
          onChange={handleChange}
          onBlur={handleBlur}
          disabled={disabled}
          placeholder={placeholder}
          aria-describedby={fieldProps['aria-describedby']}
          aria-invalid={fieldProps['aria-invalid']}
          className={cn(
            'h-full w-full min-w-0 bg-transparent px-2.5 font-mono text-table tabular-nums text-ink placeholder:text-secondary/75 focus:outline-none disabled:cursor-not-allowed',
            align === 'right' && 'text-right',
          )}
          {...props}
        />
      </div>
    );
  },
);

CurrencyInput.displayName = 'CurrencyInput';
