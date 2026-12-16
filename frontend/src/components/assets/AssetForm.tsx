import { useEffect, useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle } from 'lucide-react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  Button,
  CurrencyInput,
  DatePicker,
  FormField,
  Input,
  Select,
  StatusDot,
  Textarea,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { todayISTString } from '@/lib/format';
import type { AssetCategory } from '@/types/api';
import { ASSET_CATEGORIES, assetFormSchema, type AssetFormValues } from './asset-schema';

export interface AssetFormProps {
  mode: 'create' | 'edit';
  categories?: AssetCategory[];
  defaultValues?: Partial<AssetFormValues>;
  submitting?: boolean;
  serverError?: unknown;
  submitLabel?: string;
  onSubmit: (values: AssetFormValues) => void;
  onCancel: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

const ASSET_FORM_FIELDS = new Set<keyof AssetFormValues>([
  'asset_name',
  'asset_code',
  'asset_category',
  'brand',
  'model',
  'serial_number',
  'purchase_date',
  'purchase_price',
  'warranty_expiry_date',
  'notes',
]);

export function AssetForm({
  mode,
  categories = ASSET_CATEGORIES,
  defaultValues,
  submitting = false,
  serverError = null,
  submitLabel,
  onSubmit,
  onCancel,
  onDirtyChange,
}: AssetFormProps) {
  const resolvedDefaults: AssetFormValues = useMemo(
    () => ({
      asset_name: defaultValues?.asset_name ?? '',
      asset_code: defaultValues?.asset_code ?? '',
      asset_category: defaultValues?.asset_category ?? 'Laptop',
      brand: defaultValues?.brand ?? '',
      model: defaultValues?.model ?? '',
      serial_number: defaultValues?.serial_number ?? '',
      purchase_date: defaultValues?.purchase_date ?? '',
      purchase_price: defaultValues?.purchase_price ?? '',
      warranty_expiry_date: defaultValues?.warranty_expiry_date ?? '',
      notes: defaultValues?.notes ?? '',
    }),
    [defaultValues],
  );

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<AssetFormValues>({
    resolver: zodResolver(assetFormSchema),
    defaultValues: resolvedDefaults,
  });

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!(serverError instanceof ApiError)) return;
    for (const detail of serverError.details) {
      if (ASSET_FORM_FIELDS.has(detail.field as keyof AssetFormValues)) {
        setError(detail.field as keyof AssetFormValues, { message: detail.message });
      }
    }
  }, [serverError, setError]);

  const purchaseDate = useWatch({ control, name: 'purchase_date' });
  const todayIST = todayISTString();

  const bannerError = useMemo(() => {
    if (!serverError) return null;
    if (!(serverError instanceof ApiError)) {
      return 'Unable to save asset. Check your connection and try again.';
    }
    const mappedAny = serverError.details.some((d) =>
      ASSET_FORM_FIELDS.has(d.field as keyof AssetFormValues),
    );
    return mappedAny ? null : serverError.message;
  }, [serverError]);

  const categoryOptions = categories.map((cat) => ({ value: cat, label: cat }));

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(onSubmit)(event)} className="space-y-6">
      {bannerError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-sm border border-danger-border bg-danger-tint p-3 text-table text-danger"
        >
          <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
          <span>{bannerError}</span>
        </div>
      )}

      <fieldset className="space-y-4">
        <legend className="mb-1 w-full border-b border-hairline pb-1.5 text-caption font-semibold uppercase tracking-[0.05em] text-secondary">
          Identity
        </legend>

        <FormField label="Asset Name" required error={errors.asset_name?.message}>
          <Input
            placeholder="MacBook Pro 14 M3"
            disabled={submitting}
            {...register('asset_name')}
          />
        </FormField>

        <FormField
          label="Asset ID"
          required
          hint="Unique hardware code used across labels and audit history."
          error={errors.asset_code?.message}
        >
          <Input mono placeholder="AST-015" disabled={submitting} {...register('asset_code')} />
        </FormField>

        <FormField label="Category" required error={errors.asset_category?.message}>
          <Controller
            name="asset_category"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={field.onChange}
                options={categoryOptions}
                disabled={submitting}
              />
            )}
          />
        </FormField>

        <FormField label="Brand" required error={errors.brand?.message}>
          <Input placeholder="Apple" disabled={submitting} {...register('brand')} />
        </FormField>

        <FormField label="Model" required error={errors.model?.message}>
          <Input
            placeholder="MacBook Pro 14 (16GB / 512GB)"
            disabled={submitting}
            {...register('model')}
          />
        </FormField>

        <FormField label="Serial Number" required error={errors.serial_number?.message}>
          <Input
            mono
            placeholder="C02X94K1LVDL"
            disabled={submitting}
            {...register('serial_number')}
          />
        </FormField>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 w-full border-b border-hairline pb-1.5 text-caption font-semibold uppercase tracking-[0.05em] text-secondary">
          Purchase & Warranty
        </legend>

        <FormField label="Purchase Date" required error={errors.purchase_date?.message}>
          <DatePicker max={todayIST} disabled={submitting} {...register('purchase_date')} />
        </FormField>

        <FormField label="Purchase Price (INR)" required error={errors.purchase_price?.message}>
          <Controller
            name="purchase_price"
            control={control}
            render={({ field }) => (
              <CurrencyInput
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                disabled={submitting}
                placeholder="1,45,000.00"
              />
            )}
          />
        </FormField>

        <FormField
          label="Warranty Expiry Date"
          required
          hint={purchaseDate ? 'Must be on or after the purchase date.' : undefined}
          error={errors.warranty_expiry_date?.message}
        >
          <DatePicker
            min={purchaseDate || undefined}
            disabled={submitting}
            {...register('warranty_expiry_date')}
          />
        </FormField>

        {mode === 'create' && (
          <div className="space-y-1.5">
            <span className="block text-table font-medium text-ink">Initial Status</span>
            <div className="flex h-[34px] items-center justify-between rounded-sm border border-hairline bg-subtle px-3">
              <StatusDot tone="ok" label="Available (set automatically)" />
            </div>
          </div>
        )}
      </fieldset>

      {mode === 'create' && (
        <fieldset className="space-y-4">
          <legend className="mb-1 w-full border-b border-hairline pb-1.5 text-caption font-semibold uppercase tracking-[0.05em] text-secondary">
            Notes
          </legend>

          <FormField
            label="Notes"
            hint="Optional procurement details, RAM specs, or invoice reference."
            error={errors.notes?.message}
          >
            <Textarea
              rows={3}
              placeholder="Issued with 67W USB-C adapter and AppleCare+ coverage."
              disabled={submitting}
              {...register('notes')}
            />
          </FormField>
        </fieldset>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-4">
        <Button type="button" variant="secondary" disabled={submitting} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={submitting}>
          {submitLabel ?? (mode === 'create' ? 'Register asset' : 'Save changes')}
        </Button>
      </div>
    </form>
  );
}
