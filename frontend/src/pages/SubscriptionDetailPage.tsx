import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Info, Layers, Minus, Pencil, Plus, RefreshCw } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { authApi, exportsApi, subscriptionsApi } from '@/api';
import { useAuth, useCan } from '@/auth/auth-context';
import { normalizeMoneyDecimal } from '@/components/assets/asset-schema';
import { RenewSubscriptionDialog } from '@/components/subscriptions/RenewSubscriptionDialog';
import { CYCLE_UNIT_LABELS } from '@/components/subscriptions/subscription-calc';
import {
  BILLING_CYCLES,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_STATUSES,
  type SubscriptionFormValues,
} from '@/components/subscriptions/subscription-schema';
import { SubscriptionForm } from '@/components/subscriptions/SubscriptionForm';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  IconButton,
  KeyValue,
  MoneyText,
  PageHeader,
  Panel,
  Skeleton,
  StatusDot,
  Switch,
  Tooltip,
  getStatusTone,
  useToast,
  type DataTableColumn,
} from '@/components/ui';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { useCsvExport } from '@/hooks/useCsvExport';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime, formatINR, formatRelativeDays } from '@/lib/format';
import { invalidateSubscriptionQueries, queryKeys } from '@/lib/queryKeys';
import type { SubscriptionRenewalHistory, SubscriptionUpdateRequest } from '@/types/api';

function formatPercentCompact(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `renew-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function SubscriptionDetailPage() {
  const { id } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = useCan('write');
  const isAdmin = user?.role === 'admin';
  const historyExport = useCsvExport();

  const parsedId = id && /^[1-9]\d*$/.test(id) ? Number(id) : null;

  const [editing, setEditing] = useState(() => canWrite && searchParams.get('edit') === '1');
  const [editDirty, setEditDirty] = useState(false);
  const [renewDialog, setRenewDialog] = useState<{ key: string } | null>(null);
  const [seatDraft, setSeatDraft] = useState<{ used: number; total: number } | null>(null);
  const [seatError, setSeatError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: queryKeys.subscriptions.detail(parsedId ?? 0),
    queryFn: ({ signal }) => subscriptionsApi.get(parsedId!, signal),
    enabled: parsedId !== null,
  });

  const metaQuery = useQuery({
    queryKey: queryKeys.subscriptions.meta(),
    queryFn: ({ signal }) => subscriptionsApi.meta(signal),
    staleTime: 5 * 60_000,
  });

  const subscription = detailQuery.data?.data ?? null;

  const usersLookupQuery = useQuery({
    queryKey: ['users', 'directory-lookup'] as const,
    queryFn: ({ signal }) => authApi.listUsers({ page_size: 100 }, signal),
    enabled: Boolean(isAdmin && subscription && subscription.renewal_history.length > 0),
    staleTime: 60_000,
  });

  const userLookup = useMemo(() => {
    const map = new Map<number, string>();
    if (user) {
      map.set(user.id, user.full_name || user.email);
    }
    for (const u of usersLookupQuery.data?.data ?? []) {
      map.set(u.id, u.full_name || u.email);
    }
    return map;
  }, [user, usersLookupQuery.data?.data]);

  const currentUsed = seatDraft?.used ?? subscription?.used_licenses ?? 0;
  const currentTotal = seatDraft?.total ?? subscription?.total_licenses ?? 1;
  const hasUnsavedSeats =
    subscription !== null &&
    seatDraft !== null &&
    (seatDraft.used !== subscription.used_licenses ||
      seatDraft.total !== subscription.total_licenses);

  const unsavedGuard = useUnsavedChangesGuard((editing && editDirty) || hasUnsavedSeats);

  function closeEditMode() {
    setEditing(false);
    setEditDirty(false);
    if (searchParams.has('edit')) {
      const next = new URLSearchParams(searchParams);
      next.delete('edit');
      setSearchParams(next, { replace: true });
    }
  }

  const editMutation = useMutation({
    mutationFn: (values: SubscriptionFormValues) => {
      if (!subscription) throw new Error('Subscription not loaded');
      const patch: SubscriptionUpdateRequest = {};
      if (values.subscription_name !== subscription.subscription_name)
        patch.subscription_name = values.subscription_name;
      if (values.service_provider !== subscription.service_provider)
        patch.service_provider = values.service_provider;
      if (values.subscription_category !== subscription.subscription_category)
        patch.subscription_category = values.subscription_category;
      const normalizedCost = normalizeMoneyDecimal(values.subscription_cost);
      if (normalizedCost !== subscription.subscription_cost)
        patch.subscription_cost = normalizedCost;
      if (values.billing_cycle !== subscription.billing_cycle)
        patch.billing_cycle = values.billing_cycle;
      if (values.subscription_start_date !== subscription.subscription_start_date)
        patch.subscription_start_date = values.subscription_start_date;
      if (values.next_renewal_date !== subscription.next_renewal_date)
        patch.next_renewal_date = values.next_renewal_date;
      if (values.total_licenses !== subscription.total_licenses)
        patch.total_licenses = values.total_licenses;
      if (values.used_licenses !== subscription.used_licenses)
        patch.used_licenses = values.used_licenses;
      if (values.subscription_status !== subscription.subscription_status)
        patch.subscription_status = values.subscription_status;
      if (values.auto_renewal !== subscription.auto_renewal)
        patch.auto_renewal = values.auto_renewal;
      if (values.notes !== subscription.notes) patch.notes = values.notes;
      return subscriptionsApi.update(subscription.id, patch);
    },
    onSuccess: (response) => {
      const updated = response.data;
      setSeatDraft(null);
      setSeatError(null);
      closeEditMode();
      invalidateSubscriptionQueries(queryClient, updated.id);
      toast.success(`Subscription ${updated.subscription_name} updated.`);
    },
  });

  const autoRenewMutation = useMutation({
    mutationFn: (nextAutoRenew: boolean) => {
      if (!subscription) throw new Error('Subscription not loaded');
      return subscriptionsApi.update(subscription.id, { auto_renewal: nextAutoRenew });
    },
    onSuccess: (response) => {
      const updated = response.data;
      invalidateSubscriptionQueries(queryClient, updated.id);
      toast.success(updated.auto_renewal ? 'Auto-renew enabled.' : 'Auto-renew disabled.');
    },
    onError: (caught) => {
      const msg =
        caught instanceof ApiError ? caught.message : 'Unable to update auto-renew setting.';
      toast.error('Update failed', msg);
    },
  });

  const seatsMutation = useMutation({
    mutationFn: ({ used, total }: { used: number; total: number }) => {
      if (!subscription) throw new Error('Subscription not loaded');
      return subscriptionsApi.update(subscription.id, {
        used_licenses: used,
        total_licenses: total,
      });
    },
    onSuccess: (response) => {
      const updated = response.data;
      setSeatDraft(null);
      setSeatError(null);
      invalidateSubscriptionQueries(queryClient, updated.id);
      toast.success('License allocation saved.');
    },
    onError: (caught) => {
      if (caught instanceof ApiError) {
        const seatDetail = caught.details.find(
          (d) => d.field === 'used_licenses' || d.field === 'total_licenses',
        );
        setSeatError(seatDetail?.message ?? caught.message);
      } else {
        setSeatError('Unable to save license counts.');
      }
    },
  });

  function updateSeatDraft(nextUsed: number, nextTotal: number) {
    setSeatDraft({ used: nextUsed, total: nextTotal });
    if (nextTotal < 1) {
      setSeatError('Total licenses must be greater than zero');
    } else if (nextUsed < 0) {
      setSeatError('Used licenses cannot be negative');
    } else if (nextUsed > nextTotal) {
      setSeatError('Used licenses cannot exceed purchased licenses');
    } else {
      setSeatError(null);
    }
  }

  function handleSaveSeats() {
    if (currentTotal < 1) {
      setSeatError('Total licenses must be greater than zero');
      return;
    }
    if (currentUsed < 0) {
      setSeatError('Used licenses cannot be negative');
      return;
    }
    if (currentUsed > currentTotal) {
      setSeatError('Used licenses cannot exceed purchased licenses');
      return;
    }
    setSeatError(null);
    seatsMutation.mutate({ used: currentUsed, total: currentTotal });
  }

  const historyColumns: DataTableColumn<SubscriptionRenewalHistory>[] = [
    {
      key: 'renewed_at',
      header: 'Date renewed',
      mono: true,
      mobileRole: 'primary',
      render: (row) => {
        const actor =
          row.performed_by_user_id !== null
            ? (userLookup.get(row.performed_by_user_id) ?? `User #${row.performed_by_user_id}`)
            : 'System';
        return (
          <div className="leading-tight">
            <p className="font-mono text-table tabular-nums text-ink">
              {formatDateTime(row.renewed_at)}
            </p>
            <p className="text-caption text-secondary">by {actor}</p>
          </div>
        );
      },
    },
    {
      key: 'previous_renewal_date',
      header: 'From',
      mono: true,
      mobileRole: 'meta',
      render: (row) => formatDate(row.previous_renewal_date),
    },
    {
      key: 'next_renewal_date',
      header: 'To',
      mono: true,
      mobileRole: 'meta',
      render: (row) => formatDate(row.next_renewal_date),
    },
    {
      key: 'cost_at_renewal',
      header: 'Cost',
      align: 'right',
      mono: true,
      mobileRole: 'meta',
      render: (row) => <MoneyText value={row.cost_at_renewal} />,
    },
  ];

  if (
    parsedId === null ||
    (detailQuery.error instanceof ApiError && detailQuery.error.status === 404)
  ) {
    return (
      <div className="space-y-4">
        <PageHeader
          breadcrumb={
            <Link to="/subscriptions" className="inline-flex items-center gap-1 hover:text-accent">
              <ArrowLeft size={12} strokeWidth={1.75} />
              <span>Subscriptions</span>
            </Link>
          }
          title="Subscription not found"
        />
        <Panel>
          <EmptyState
            icon={Layers}
            title="This subscription could not be found."
            description="It may have been removed or the URL subscription ID is invalid."
            action={
              <Button variant="secondary" onClick={() => navigate('/subscriptions')}>
                Back to Subscriptions
              </Button>
            }
          />
        </Panel>
      </div>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="space-y-2 border-b border-hairline pb-4">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Panel title="Subscription details">
              <div className="space-y-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-8 w-full" />
                ))}
              </div>
            </Panel>
          </div>
          <div className="space-y-4 lg:col-span-5">
            <Panel title="Cost breakdown">
              <Skeleton className="h-24 w-full" />
            </Panel>
            <Panel title="License allocation">
              <Skeleton className="h-24 w-full" />
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  if (detailQuery.error || !subscription) {
    const message =
      detailQuery.error instanceof ApiError
        ? detailQuery.error.message
        : detailQuery.error instanceof Error
          ? detailQuery.error.message
          : 'Unable to load subscription details.';
    return (
      <div className="space-y-4">
        <PageHeader
          breadcrumb={
            <Link to="/subscriptions" className="inline-flex items-center gap-1 hover:text-accent">
              <ArrowLeft size={12} strokeWidth={1.75} />
              <span>Subscriptions</span>
            </Link>
          }
          title="Subscription detail"
        />
        <ErrorState message={message} onRetry={() => void detailQuery.refetch()} />
      </div>
    );
  }

  const categories = metaQuery.data?.data.categories ?? SUBSCRIPTION_CATEGORIES;
  const cycles = metaQuery.data?.data.cycles ?? BILLING_CYCLES;
  const statuses = metaQuery.data?.data.statuses ?? SUBSCRIPTION_STATUSES;
  const isActive = subscription.subscription_status === 'Active';
  const utilPct = Math.min(100, Math.max(0, subscription.license_utilization_percent));

  return (
    <div className="space-y-4">
      <PageHeader
        breadcrumb={
          <Link to="/subscriptions" className="inline-flex items-center gap-1 hover:text-accent">
            <ArrowLeft size={12} strokeWidth={1.75} />
            <span>Subscriptions</span>
          </Link>
        }
        title={subscription.subscription_name}
        description={`${subscription.service_provider} · ${subscription.subscription_category}`}
        actions={
          <>
            <span className="inline-flex items-center rounded-sm border border-hairline bg-surface px-2.5 py-1.5">
              <StatusDot
                tone={getStatusTone(subscription.subscription_status)}
                label={subscription.subscription_status}
              />
            </span>

            {canWrite && (
              <>
                <Button
                  variant="secondary"
                  leftIcon={<Pencil size={14} strokeWidth={1.5} />}
                  onClick={() => {
                    if (editing) {
                      closeEditMode();
                    } else {
                      setEditing(true);
                    }
                  }}
                >
                  {editing ? 'Cancel edit' : 'Edit'}
                </Button>

                {isActive ? (
                  <Button
                    variant="primary"
                    leftIcon={<RefreshCw size={14} strokeWidth={1.5} />}
                    onClick={() => setRenewDialog({ key: createIdempotencyKey() })}
                  >
                    Renew
                  </Button>
                ) : (
                  <Tooltip content="Only Active subscriptions can be renewed.">
                    <span tabIndex={0}>
                      <Button
                        variant="primary"
                        disabled
                        leftIcon={<RefreshCw size={14} strokeWidth={1.5} />}
                      >
                        Renew
                      </Button>
                    </span>
                  </Tooltip>
                )}
              </>
            )}
          </>
        }
      />

      {subscription.excluded_from_totals && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-sm border border-hairline bg-subtle px-3.5 py-2.5 text-table text-secondary"
        >
          <Info size={15} strokeWidth={1.5} className="shrink-0 text-tertiary" />
          <span>Excluded from recurring expense totals.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left column: Details + Renewal history */}
        <div className="space-y-4 lg:col-span-7">
          <Panel
            title="Subscription details"
            description={
              editing
                ? 'Modify cost, status, license counts, renewal date, auto-renew, or notes.'
                : 'Contract terms, billing schedule, and administrative notes.'
            }
            actions={
              canWrite && !editing ? (
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<Pencil size={13} strokeWidth={1.5} />}
                  onClick={() => setEditing(true)}
                >
                  Edit details
                </Button>
              ) : undefined
            }
          >
            {editing ? (
              <SubscriptionForm
                mode="edit"
                categories={categories}
                cycles={cycles}
                statuses={statuses}
                defaultValues={{
                  subscription_name: subscription.subscription_name,
                  service_provider: subscription.service_provider,
                  subscription_category: subscription.subscription_category,
                  subscription_cost: subscription.subscription_cost,
                  billing_cycle: subscription.billing_cycle,
                  subscription_start_date: subscription.subscription_start_date,
                  next_renewal_date: subscription.next_renewal_date,
                  total_licenses: subscription.total_licenses,
                  used_licenses: subscription.used_licenses,
                  subscription_status: subscription.subscription_status,
                  auto_renewal: subscription.auto_renewal,
                  notes: subscription.notes,
                }}
                submitting={editMutation.isPending}
                serverError={editMutation.error}
                submitLabel="Save details"
                onDirtyChange={setEditDirty}
                onCancel={closeEditMode}
                onSubmit={(values) => editMutation.mutate(values)}
              />
            ) : (
              <KeyValue
                columns={2}
                items={[
                  { label: 'Subscription Name', value: subscription.subscription_name },
                  { label: 'Service Provider', value: subscription.service_provider },
                  { label: 'Category', value: subscription.subscription_category },
                  { label: 'Billing Cycle', value: subscription.billing_cycle },
                  {
                    label: 'Billed Cost',
                    value: (
                      <span>
                        <MoneyText value={subscription.subscription_cost} />{' '}
                        <span className="font-sans text-caption text-secondary">
                          {CYCLE_UNIT_LABELS[subscription.billing_cycle]}
                        </span>
                      </span>
                    ),
                    mono: true,
                  },
                  {
                    label: 'Status',
                    value: (
                      <StatusDot
                        tone={getStatusTone(subscription.subscription_status)}
                        label={subscription.subscription_status}
                      />
                    ),
                  },
                  {
                    label: 'Start Date',
                    value: formatDate(subscription.subscription_start_date),
                    mono: true,
                  },
                  {
                    label: 'Next Renewal',
                    value: formatDate(subscription.next_renewal_date),
                    mono: true,
                  },
                  {
                    label: 'Licenses',
                    value: `${subscription.used_licenses} / ${subscription.total_licenses} (${formatPercentCompact(subscription.license_utilization_percent)})`,
                    mono: true,
                  },
                  {
                    label: 'Auto-renew',
                    value: subscription.auto_renewal ? 'Yes' : 'No',
                  },
                  {
                    label: 'Notes',
                    value: subscription.notes || 'No notes recorded.',
                    fullWidth: true,
                  },
                  { label: 'Created', value: formatDateTime(subscription.created_at), mono: true },
                  { label: 'Updated', value: formatDateTime(subscription.updated_at), mono: true },
                ]}
              />
            )}
          </Panel>

          <Panel
            title="Renewal history"
            description="Latest renewal cycles recorded for this subscription."
            actions={
              <Button
                variant="secondary"
                size="sm"
                loading={historyExport.isDownloading}
                onClick={() =>
                  void historyExport.download(
                    () => exportsApi.renewalHistory({ subscription_id: subscription.id }),
                    `${subscription.subscription_name.replace(/[^a-z0-9]+/gi, '-')}-renewal-history`,
                  )
                }
              >
                Export history
              </Button>
            }
            noPadding
          >
            <DataTable
              columns={historyColumns}
              rows={subscription.renewal_history}
              getRowKey={(row) => row.id}
              stickyFirstColumn={false}
              emptyState={
                <div className="px-5 py-6 text-table text-secondary">No renewals recorded yet.</div>
              }
            />
          </Panel>
        </div>

        {/* Right column: Cost, License, Renewal */}
        <div className="space-y-4 lg:col-span-5">
          <Panel title="Cost breakdown">
            <dl className="divide-y divide-hairline">
              <div className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0">
                <dt className="text-table text-secondary">
                  Cost {CYCLE_UNIT_LABELS[subscription.billing_cycle]}
                </dt>
                <dd className="font-mono text-table font-medium tabular-nums text-ink">
                  <MoneyText value={subscription.subscription_cost} />
                </dd>
              </div>

              <div className="flex items-baseline justify-between gap-3 py-2.5">
                <dt className="text-table text-secondary">Monthly equivalent</dt>
                <dd className="font-mono text-table font-semibold tabular-nums text-ink">
                  <MoneyText value={subscription.monthly_equivalent_cost} />
                </dd>
              </div>

              <div className="flex items-baseline justify-between gap-3 py-2.5">
                <dt className="text-table text-secondary">Annual equivalent</dt>
                <dd className="font-mono text-table font-semibold tabular-nums text-ink">
                  <MoneyText value={subscription.annual_equivalent_cost} />
                </dd>
              </div>

              <div className="flex items-start justify-between gap-3 pt-2.5">
                <dt className="text-table text-secondary">
                  <span className="block">Estimated unused-license cost / mo</span>
                  <span className="mt-0.5 block text-caption text-tertiary">
                    Estimated allocation, not actual savings
                  </span>
                </dt>
                <dd
                  className={cn(
                    'font-mono text-table font-medium tabular-nums',
                    subscription.low_utilization && isActive ? 'text-warn' : 'text-ink',
                  )}
                >
                  <MoneyText value={subscription.estimated_unused_license_monthly_cost} />
                </dd>
              </div>
            </dl>
          </Panel>

          <Panel
            title="License allocation"
            actions={
              subscription.low_utilization ? <Badge tone="warn">Low usage</Badge> : undefined
            }
          >
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-table font-medium tabular-nums text-ink">
                    {subscription.used_licenses} / {subscription.total_licenses} seats ·{' '}
                    {formatPercentCompact(subscription.license_utilization_percent)}
                  </span>
                  <span className="font-mono text-caption tabular-nums text-secondary">
                    {subscription.unused_licenses} unused
                  </span>
                </div>

                {/* Utilization bar with 50% threshold marker */}
                <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-hairline">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all duration-150',
                      subscription.low_utilization ? 'bg-warn' : 'bg-accent',
                    )}
                    style={{ width: `${utilPct}%` }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-y-0 left-1/2 w-[1.5px] -translate-x-1/2 bg-ink/55"
                  />
                </div>
                <div className="flex justify-between text-[11px] text-tertiary">
                  <span>0%</span>
                  <span>50% threshold</span>
                  <span>100%</span>
                </div>
              </div>

              {subscription.low_utilization && (
                <p className="rounded-sm border border-warn-border bg-warn-tint px-3 py-2 text-caption text-warn">
                  Utilization is below 50%. {subscription.unused_licenses} seats are unused
                  {isActive
                    ? ` (${formatINR(subscription.estimated_unused_license_monthly_cost)}/mo estimated).`
                    : '.'}
                </p>
              )}

              {canWrite && (
                <div className="space-y-3 border-t border-hairline pt-3">
                  {seatError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-sm border border-danger-border bg-danger-tint p-2.5 text-caption text-danger"
                    >
                      <AlertCircle size={14} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                      <span>{seatError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="stepper-used"
                        className="text-caption font-medium text-secondary"
                      >
                        Used seats
                      </label>
                      <div className="flex items-center gap-1">
                        <IconButton
                          variant="secondary"
                          size="sm"
                          aria-label="Decrease used seats"
                          disabled={seatsMutation.isPending || currentUsed <= 0}
                          onClick={() =>
                            updateSeatDraft(Math.max(0, currentUsed - 1), currentTotal)
                          }
                        >
                          <Minus size={13} strokeWidth={1.75} />
                        </IconButton>
                        <input
                          id="stepper-used"
                          type="number"
                          min={0}
                          value={currentUsed}
                          disabled={seatsMutation.isPending}
                          onChange={(event) => {
                            const val = Number(event.target.value);
                            updateSeatDraft(Number.isFinite(val) ? val : 0, currentTotal);
                          }}
                          className="h-7 w-full min-w-0 rounded-sm border border-control bg-surface px-2 text-center font-mono text-table tabular-nums text-ink focus:border-accent focus:outline-none"
                        />
                        <IconButton
                          variant="secondary"
                          size="sm"
                          aria-label="Increase used seats"
                          disabled={seatsMutation.isPending || currentUsed >= currentTotal}
                          onClick={() => updateSeatDraft(currentUsed + 1, currentTotal)}
                        >
                          <Plus size={13} strokeWidth={1.75} />
                        </IconButton>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="stepper-total"
                        className="text-caption font-medium text-secondary"
                      >
                        Total seats
                      </label>
                      <div className="flex items-center gap-1">
                        <IconButton
                          variant="secondary"
                          size="sm"
                          aria-label="Decrease total seats"
                          disabled={seatsMutation.isPending || currentTotal <= 1}
                          onClick={() =>
                            updateSeatDraft(currentUsed, Math.max(1, currentTotal - 1))
                          }
                        >
                          <Minus size={13} strokeWidth={1.75} />
                        </IconButton>
                        <input
                          id="stepper-total"
                          type="number"
                          min={1}
                          value={currentTotal}
                          disabled={seatsMutation.isPending}
                          onChange={(event) => {
                            const val = Number(event.target.value);
                            updateSeatDraft(currentUsed, Number.isFinite(val) ? val : 1);
                          }}
                          className="h-7 w-full min-w-0 rounded-sm border border-control bg-surface px-2 text-center font-mono text-table tabular-nums text-ink focus:border-accent focus:outline-none"
                        />
                        <IconButton
                          variant="secondary"
                          size="sm"
                          aria-label="Increase total seats"
                          disabled={seatsMutation.isPending}
                          onClick={() => updateSeatDraft(currentUsed, currentTotal + 1)}
                        >
                          <Plus size={13} strokeWidth={1.75} />
                        </IconButton>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    {hasUnsavedSeats && (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={seatsMutation.isPending}
                        onClick={() => {
                          setSeatDraft(null);
                          setSeatError(null);
                        }}
                      >
                        Reset
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!hasUnsavedSeats || Boolean(seatError)}
                      loading={seatsMutation.isPending}
                      onClick={handleSaveSeats}
                    >
                      Save seats
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Renewal & auto-renew">
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-3">
                <div>
                  <p className="text-caption font-medium text-secondary">Next renewal date</p>
                  <p className="font-mono text-section font-semibold tabular-nums text-ink">
                    {formatDate(subscription.next_renewal_date)}
                  </p>
                </div>
                {isActive ? (
                  <span
                    className={cn(
                      'text-table font-medium',
                      subscription.days_until_renewal < 0
                        ? 'text-danger'
                        : subscription.days_until_renewal <= 30
                          ? 'text-warn'
                          : 'text-secondary',
                    )}
                  >
                    {formatRelativeDays(subscription.days_until_renewal)}
                  </span>
                ) : (
                  <span className="text-caption text-tertiary">Not applicable</span>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-hairline pt-3">
                <div>
                  <p className="text-table font-medium text-ink">Auto-renew</p>
                  <p className="text-caption text-secondary">Saves immediately when toggled.</p>
                </div>
                <Switch
                  aria-label="Toggle auto-renew"
                  checked={subscription.auto_renewal}
                  disabled={!canWrite || autoRenewMutation.isPending}
                  onCheckedChange={(checked) => autoRenewMutation.mutate(checked)}
                />
              </div>

              {canWrite && (
                <div className="border-t border-hairline pt-3">
                  <Button
                    variant="primary"
                    className="w-full"
                    disabled={!isActive}
                    leftIcon={<RefreshCw size={14} strokeWidth={1.5} />}
                    onClick={() => setRenewDialog({ key: createIdempotencyKey() })}
                  >
                    Record renewal
                  </Button>
                  {!isActive && (
                    <p className="mt-1.5 text-caption text-secondary">
                      Only Active subscriptions can be renewed.
                    </p>
                  )}
                </div>
              )}
            </div>
          </Panel>
        </div>
      </div>

      <RenewSubscriptionDialog
        subscription={subscription}
        idempotencyKey={renewDialog?.key ?? ''}
        open={renewDialog !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setRenewDialog(null);
        }}
      />

      <ConfirmDialog
        open={unsavedGuard.confirmOpen}
        onOpenChange={unsavedGuard.setConfirmOpen}
        title="Discard unsaved changes?"
        description="You have unsaved subscription changes. Leaving now will discard them."
        confirmLabel="Leave page"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={unsavedGuard.confirmLeave}
      />
    </div>
  );
}
