import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { useFormFieldControlProps } from './form-field-context';

export interface DatePickerProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  invalid?: boolean;
}

export const DatePicker = forwardRef<HTMLInputElement, DatePickerProps>(
  (
    {
      invalid,
      className,
      id,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      disabled,
      ...props
    },
    ref,
  ) => {
    const explicitInvalid =
      invalid ??
      (ariaInvalid !== undefined ? ariaInvalid === true || ariaInvalid === 'true' : undefined);
    const fieldProps = useFormFieldControlProps(id, ariaDescribedBy, explicitInvalid);
    const hasError = Boolean(fieldProps['aria-invalid']);

    return (
      <input
        ref={ref}
        type="date"
        id={fieldProps.id}
        disabled={disabled}
        aria-describedby={fieldProps['aria-describedby']}
        aria-invalid={fieldProps['aria-invalid']}
        className={cn(
          'h-[34px] w-full rounded-sm border bg-surface px-2.5 font-mono text-table tabular-nums text-ink focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:bg-subtle disabled:text-secondary',
          hasError ? 'border-danger focus:border-danger' : 'border-control',
          className,
        )}
        {...props}
      />
    );
  },
);

DatePicker.displayName = 'DatePicker';
