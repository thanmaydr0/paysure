import { createContext, useContext } from 'react';

export interface FormFieldContextValue {
  inputId: string;
  describedBy?: string;
  invalid: boolean;
}

export const FormFieldContext = createContext<FormFieldContextValue | null>(null);

export function useFormFieldControlProps(
  explicitId?: string,
  explicitDescribedBy?: string,
  explicitInvalid?: boolean,
) {
  const ctx = useContext(FormFieldContext);
  const id = explicitId ?? ctx?.inputId;
  const describedBy =
    [ctx?.describedBy, explicitDescribedBy].filter(Boolean).join(' ') || undefined;
  const invalid = explicitInvalid ?? ctx?.invalid ?? false;
  return { id, 'aria-describedby': describedBy, 'aria-invalid': invalid || undefined };
}
