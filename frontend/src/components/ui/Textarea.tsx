import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { useFormFieldControlProps } from './form-field-context';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      invalid,
      className,
      id,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      disabled,
      rows = 3,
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
      <textarea
        ref={ref}
        id={fieldProps.id}
        rows={rows}
        disabled={disabled}
        aria-describedby={fieldProps['aria-describedby']}
        aria-invalid={fieldProps['aria-invalid']}
        className={cn(
          'w-full rounded-sm border bg-surface px-2.5 py-2 text-table text-ink placeholder:text-secondary/75 focus:border-accent focus:outline-none disabled:cursor-not-allowed disabled:bg-subtle disabled:text-secondary',
          hasError ? 'border-danger focus:border-danger' : 'border-control',
          className,
        )}
        {...props}
      />
    );
  },
);

Textarea.displayName = 'Textarea';
