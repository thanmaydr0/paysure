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
  Switch,
  Textarea,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { formatINR, formatPercent, todayISTString } from '@/lib/format';
import type { BillingCycle, SubscriptionCategory, SubscriptionStatus } from '@/types/api';
import {
  addBillingCycle,
  computeMonthlyAndAnnualPreview,
  computeUtilizationPreview,
} from './subscription-calc';
import {
  BILLING_CYCLES,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_STATUSES,
  subscriptionFormSchema,
  type SubscriptionFormValues,
} from './subscription-schema';

export interface SubscriptionFormProps {
  mode: 'create' | 'edit';
  categories?: SubscriptionCategory[];
  cycles?: BillingCycle[];
  statuses?: SubscriptionStatus[];
  defaultValues?: Partial<SubscriptionFormValues>;
  submitting?: boolean;
  serverError?: unknown;
  submitLabel?: string;
  onSubmit: (values: SubscriptionFormValues) => void;
  onCancel: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

const SUBSCRIPTION_FIELDS = new Set<keyof SubscriptionFormValues>([
  'subscription_name',
  'service_provider',
  'subscription_category',
  'subscription_cost',
  'billing_cycle',
  'subscription_start_date',
  'next_renewal_date',
  'total_licenses',
  'used_licenses',
  'subscription_status',
  'auto_renewal',
  'notes',
]);

export function SubscriptionForm({
  mode,
  categories = SUBSCRIPTION_CATEGORIES,
  cycles = BILLING_CYCLES,
  statuses = SUBSCRIPTION_STATUSES,
  defaultValues,
  submitting = false,
  serverError = null,
  submitLabel,
  onSubmit,
  onCancel,
  onDirtyChange,
}: SubscriptionFormProps) {
  const defaultStart = todayISTString();
  const resolvedDefaults: SubscriptionFormValues = useMemo(
    () => ({
      subscription_name: defaultValues?.subscription_name ?? '',
      service_provider: defaultValues?.service_provider ?? '',
      subscription_category: defaultValues?.subscription_category ?? 'Productivity Software',
      subscription_cost: defaultValues?.subscription_cost ?? '',
      billing_cycle: defaultValues?.billing_cycle ?? 'Monthly',
      subscription_start_date: defaultValues?.subscription_start_date ?? defaultStart,
      next_renewal_date: defaultValues?.next_renewal_date ?? '',
      total_licenses: defaultValues?.total_licenses ?? 1,
      used_licenses: defaultValues?.used_licenses ?? 0,
      subscription_status: defaultValues?.subscription_status ?? 'Active',
      auto_renewal: defaultValues?.auto_renewal ?? false,
      notes: defaultValues?.notes ?? '',
    }),
    [defaultStart, defaultValues],
  );

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isDirty },
  } = useForm<SubscriptionFormValues>({
    resolver: zodResolver(subscriptionFormSchema),
    defaultValues: resolvedDefaults,
  });

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!(serverError instanceof ApiError)) return;
    for (const detail of serverError.details) {
      if (SUBSCRIPTION_FIELDS.has(detail.field as keyof SubscriptionFormValues)) {
        setError(detail.field as keyof SubscriptionFormValues, { message: detail.message });
      }
    }
  }, [serverError, setError]);

  const watchedCost = useWatch({ control, name: 'subscription_cost' });
  const watchedCycle = useWatch({ control, name: 'billing_cycle' });
  const watchedStartDate = useWatch({ control, name: 'subscription_start_date' });
  const watchedTotalLicenses = useWatch({ control, name: 'total_licenses' });
  const watchedUsedLicenses = useWatch({ control, name: 'used_licenses' });

  const costPreview = useMemo(
    () => computeMonthlyAndAnnualPreview(watchedCost ?? '', watchedCycle ?? 'Monthly'),
    [watchedCost, watchedCycle],
  );

  const licensePreview = useMemo(
    () => computeUtilizationPreview(Number(watchedTotalLicenses), Number(watchedUsedLicenses)),
    [watchedTotalLicenses, watchedUsedLicenses],
  );

  const bannerError = useMemo(() => {
    if (!serverError) return null;
    if (!(serverError instanceof ApiError)) {
      return 'Unable to save subscription. Check your connection and try again.';
    }
    const mappedAny = serverError.details.some((d) =>
      SUBSCRIPTION_FIELDS.has(d.field as keyof SubscriptionFormValues),
    );
    return mappedAny ? null : serverError.message;
  }, [serverError]);

  function handleSuggestNextRenewal() {
    const baseDate = /^\d{4}-\d{2}-\d{2}$/.test(watchedStartDate ?? '')
      ? watchedStartDate
      : defaultStart;
    const suggested = addBillingCycle(baseDate, watchedCycle ?? 'Monthly');
    setValue('next_renewal_date', suggested, { shouldDirty: true, shouldValidate: true });
  }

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
          Service
        </legend>

        <FormField label="Subscription Name" required error={errors.subscription_name?.message}>
          <Input
            placeholder="Figma Organization"
            disabled={submitting}
            {...register('subscription_name')}
          />
        </FormField>

        <FormField label="Service Provider" required error={errors.service_provider?.message}>
          <Input placeholder="Figma" disabled={submitting} {...register('service_provider')} />
        </FormField>

        <FormField label="Category" required error={errors.subscription_category?.message}>
          <Controller
            name="subscription_category"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={field.onChange}
                options={categories.map((cat) => ({ value: cat, label: cat }))}
                disabled={submitting}
              />
            )}
          />
        </FormField>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 w-full border-b border-hairline pb-1.5 text-caption font-semibold uppercase tracking-[0.05em] text-secondary">
          Billing
        </legend>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            label="Cost (INR)"
            required
            hint={
              costPreview
                ? `Equivalent to ${formatINR(costPreview.monthly)} per month · ${formatINR(costPreview.annual)} per year`
                : 'Enter the billed amount per cycle.'
            }
            error={errors.subscription_cost?.message}
          >
            <Controller
              name="subscription_cost"
              control={control}
              render={({ field }) => (
                <CurrencyInput
                  value={field.value}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  disabled={submitting}
                  placeholder="24,000.00"
                />
              )}
            />
          </FormField>

          <FormField label="Billing Cycle" required error={errors.billing_cycle?.message}>
            <Controller
              name="billing_cycle"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  options={cycles.map((c) => ({ value: c, label: c }))}
                  disabled={submitting}
                />
              )}
            />
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Start Date" required error={errors.subscription_start_date?.message}>
            <DatePicker disabled={submitting} {...register('subscription_start_date')} />
          </FormField>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="next-renewal-date-input" className="text-table font-medium text-ink">
                Next Renewal Date <span className="text-danger">*</span>
              </label>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSuggestNextRenewal}
                className="text-caption font-medium text-accent hover:underline disabled:opacity-50"
              >
                Suggest next renewal
              </button>
            </div>
            <DatePicker
              id="next-renewal-date-input"
              min={watchedStartDate || undefined}
              invalid={Boolean(errors.next_renewal_date)}
              aria-describedby={errors.next_renewal_date ? 'next-renewal-date-error' : undefined}
              disabled={submitting}
              {...register('next_renewal_date')}
            />
            {errors.next_renewal_date?.message && (
              <p id="next-renewal-date-error" role="alert" className="text-caption text-danger">
                {errors.next_renewal_date.message}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Status" required error={errors.subscription_status?.message}>
            <Controller
              name="subscription_status"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  options={statuses.map((st) => ({ value: st, label: st }))}
                  disabled={submitting}
                />
              )}
            />
          </FormField>

          <FormField label="Auto-renew" hint="Indicates whether the vendor renews automatically.">
            <Controller
              name="auto_renewal"
              control={control}
              render={({ field }) => (
                <label className="inline-flex h-[34px] cursor-pointer items-center gap-2.5 rounded-sm border border-control bg-surface px-3">
                  <Switch
                    aria-label="Auto-renew"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    disabled={submitting}
                  />
                  <span className="text-table text-ink">
                    {field.value ? 'Enabled' : 'Disabled'}
                  </span>
                </label>
              )}
            />
          </FormField>
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 w-full border-b border-hairline pb-1.5 text-caption font-semibold uppercase tracking-[0.05em] text-secondary">
          Licenses
        </legend>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Total Licenses" required error={errors.total_licenses?.message}>
            <Input
              type="number"
              mono
              min={1}
              step={1}
              disabled={submitting}
              {...register('total_licenses', {
                setValueAs: (v: string) => (v === '' ? Number.NaN : Number(v)),
              })}
            />
          </FormField>

          <FormField label="Used Licenses" required error={errors.used_licenses?.message}>
            <Input
              type="number"
              mono
              min={0}
              step={1}
              disabled={submitting}
              {...register('used_licenses', {
                setValueAs: (v: string) => (v === '' ? Number.NaN : Number(v)),
              })}
            />
          </FormField>
        </div>

        {licensePreview && (
          <p className="text-caption text-secondary">
            <span className="font-mono tabular-nums text-ink">{licensePreview.unused} unused</span>{' '}
            ·{' '}
            <span className="font-mono tabular-nums text-ink">
              {formatPercent(licensePreview.percent, licensePreview.percent % 1 === 0 ? 0 : 1)}{' '}
              utilization
            </span>
            {licensePreview.isLow && (
              <span className="ml-2 font-medium text-warn">· Low utilization (&lt;50%)</span>
            )}
          </p>
        )}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 w-full border-b border-hairline pb-1.5 text-caption font-semibold uppercase tracking-[0.05em] text-secondary">
          Notes
        </legend>

        <FormField
          label="Notes"
          hint="Optional contract owner, invoice reference, or seat allocation notes."
          error={errors.notes?.message}
        >
          <Textarea
            rows={3}
            placeholder="Enterprise annual agreement managed by Engineering."
            disabled={submitting}
            {...register('notes')}
          />
        </FormField>
      </fieldset>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-hairline pt-4">
        <Button type="button" variant="secondary" disabled={submitting} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={submitting}>
          {submitLabel ?? (mode === 'create' ? 'Create subscription' : 'Save changes')}
        </Button>
      </div>
    </form>
  );
}
