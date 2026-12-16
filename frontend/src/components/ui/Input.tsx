import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useFormFieldControlProps } from './form-field-context';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
  mono?: boolean;
  leftAdornment?: ReactNode;
  rightAdornment?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      invalid,
      mono = false,
      leftAdornment,
      rightAdornment,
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
      <div
        className={cn(
          'flex h-[34px] w-full items-center rounded-sm border bg-surface text-table text-ink transition-colors duration-100 focus-within:border-accent',
          hasError ? 'border-danger focus-within:border-danger' : 'border-control',
          disabled && 'cursor-not-allowed bg-subtle text-secondary opacity-80',
          className,
        )}
      >
        {leftAdornment && (
          <span className="flex shrink-0 items-center pl-2.5 text-secondary">{leftAdornment}</span>
        )}
        <input
          ref={ref}
          id={fieldProps.id}
          aria-describedby={fieldProps['aria-describedby']}
          aria-invalid={fieldProps['aria-invalid']}
          disabled={disabled}
          className={cn(
            'h-full w-full min-w-0 bg-transparent px-2.5 text-table text-ink placeholder:text-secondary/75 focus:outline-none disabled:cursor-not-allowed',
            leftAdornment && 'pl-1.5',
            rightAdornment && 'pr-1.5',
            mono && 'font-mono tabular-nums',
          )}
          {...props}
        />
        {rightAdornment && (
          <span className="flex shrink-0 items-center pr-1.5 text-secondary">{rightAdornment}</span>
        )}
      </div>
    );
  },
);

Input.displayName = 'Input';
