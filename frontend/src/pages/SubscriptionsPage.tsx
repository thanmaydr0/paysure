import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Check,
  Columns3,
  Download,
  Eye,
  Layers,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { subscriptionsApi } from '@/api';
import { useCan } from '@/auth/auth-context';
import { RenewSubscriptionDialog } from '@/components/subscriptions/RenewSubscriptionDialog';
import { CYCLE_UNIT_LABELS } from '@/components/subscriptions/subscription-calc';
import {
  BILLING_CYCLES,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_STATUSES,
} from '@/components/subscriptions/subscription-schema';
import {
  Badge,
  Button,
  Combobox,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FilterBar,
  IconButton,
  MoneyText,
  PageHeader,
  Select,
  Skeleton,
  StatusDot,
  Switch,
  getStatusTone,
  type DataTableColumn,
} from '@/components/ui';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { useCsvExport } from '@/hooks/useCsvExport';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatRelativeDays } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import type {
  BillingCycle,
  SortOrder,
  Subscription,
  SubscriptionCategory,
  SubscriptionListParams,
  SubscriptionStatus,
} from '@/types/api';

const SUBSCRIPTION_FILTER_DEFAULTS = {
  filters: {
    status: '',
    billing_cycle: '',
    category: '',
    provider: '',
    low_utilization: '',
    renewing_within_days: '',
    auto_renewal: '',
  },
  defaultSort: 'subscription_name',
  defaultOrder: 'asc' as const,
  defaultPageSize: 25,
};

const ALLOWED_SORTS = new Set<NonNullable<SubscriptionListParams['sort']>>([
  'subscription_name',
  'service_provider',
  'subscription_cost',
  'monthly_equivalent',
  'next_renewal_date',
  'utilization',
  'created_at',
]);

const SORT_MENU_OPTIONS = [
  { value: 'subscription_name:asc', label: 'Name (A–Z)' },
  { value: 'subscription_name:desc', label: 'Name (Z–A)' },
  { value: 'subscription_cost:desc', label: 'Cost (High–Low)' },
  { value: 'subscription_cost:asc', label: 'Cost (Low–High)' },
  { value: 'monthly_equivalent:desc', label: 'Monthly Eq. (High–Low)' },
  { value: 'monthly_equivalent:asc', label: 'Monthly Eq. (Low–High)' },
  { value: 'next_renewal_date:asc', label: 'Renewal Date (Soonest)' },
  { value: 'next_renewal_date:desc', label: 'Renewal Date (Latest)' },
  { value: 'utilization:asc', label: 'Utilization (Lowest)' },
  { value: 'utilization:desc', label: 'Utilization (Highest)' },
];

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

function renderRenewalCell(sub: Subscription) {
  if (sub.subscription_status !== 'Active') {
    return (
      <div className="flex flex-col leading-tight">
        <span className="font-mono text-table tabular-nums text-secondary">
          {formatDate(sub.next_renewal_date)}
        </span>
        <span className="text-caption text-tertiary">Not applicable</span>
      </div>
    );
  }

  const relative = formatRelativeDays(sub.days_until_renewal);
  const isOverdue = sub.days_until_renewal < 0;
  const isDueSoon = !isOverdue && sub.days_until_renewal <= 30;

  return (
    <div className="flex flex-col leading-tight">
      <span className="font-mono text-table tabular-nums text-ink">
        {formatDate(sub.next_renewal_date)}
      </span>
      <span
        className={cn(
          'text-caption font-medium',
          isOverdue ? 'text-danger' : isDueSoon ? 'text-warn' : 'text-secondary',
        )}
      >
        {relative}
      </span>
    </div>
  );
}

export function SubscriptionsPage() {
  const navigate = useNavigate();
  const canWrite = useCan('write');
  const csvExport = useCsvExport();

  const {
    q,
    page,
    pageSize,
    sort,
    order,
    filters,
    hasActiveFilters,
    setSearch,
    setFilter,
    setSort,
    setPage,
    setPageSize,
    clearFilters,
  } = useUrlFilters(SUBSCRIPTION_FILTER_DEFAULTS);

  const [showMonthlyEq, setShowMonthlyEq] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true,
  );
  const [renewTarget, setRenewTarget] = useState<{
    subscription: Subscription;
    key: string;
  } | null>(null);

  const resolvedSort = (
    ALLOWED_SORTS.has(sort as NonNullable<SubscriptionListParams['sort']>)
      ? sort
      : 'subscription_name'
  ) as NonNullable<SubscriptionListParams['sort']>;

  const lowUtilBool =
    filters.low_utilization === 'true'
      ? true
      : filters.low_utilization === 'false'
        ? false
        : undefined;

  const autoRenewBool =
    filters.auto_renewal === 'true' ? true : filters.auto_renewal === 'false' ? false : undefined;

  const renewingDaysNum = filters.renewing_within_days
    ? Number(filters.renewing_within_days)
    : undefined;

  const sharedFilterParams: Omit<SubscriptionListParams, 'page' | 'page_size' | 'sort' | 'order'> =
    {
      q: q || undefined,
      status: (filters.status || undefined) as SubscriptionStatus | undefined,
      billing_cycle: (filters.billing_cycle || undefined) as BillingCycle | undefined,
      category: (filters.category || undefined) as SubscriptionCategory | undefined,
      provider: filters.provider || undefined,
      low_utilization: lowUtilBool,
      renewing_within_days:
        renewingDaysNum !== undefined && Number.isInteger(renewingDaysNum) && renewingDaysNum >= 0
          ? renewingDaysNum
          : undefined,
      auto_renewal: autoRenewBool,
    };

  const listParams: SubscriptionListParams = {
    ...sharedFilterParams,
    page,
    page_size: pageSize,
    sort: resolvedSort,
    order,
  };

  const subscriptionsQuery = useQuery({
    queryKey: queryKeys.subscriptions.list(listParams),
    queryFn: ({ signal }) => subscriptionsApi.list(listParams, signal),
  });

  const totalsQuery = useQuery({
    queryKey: queryKeys.subscriptions.totals(sharedFilterParams),
    queryFn: ({ signal }) => subscriptionsApi.totals(sharedFilterParams, signal),
  });

  const metaQuery = useQuery({
    queryKey: queryKeys.subscriptions.meta(),
    queryFn: ({ signal }) => subscriptionsApi.meta(signal),
    staleTime: 5 * 60_000,
  });

  const subscriptions = subscriptionsQuery.data?.data ?? [];
  const meta = subscriptionsQuery.data?.meta;
  const totals = totalsQuery.data?.data;
  const categories = metaQuery.data?.data.categories ?? SUBSCRIPTION_CATEGORIES;
  const cycles = metaQuery.data?.data.cycles ?? BILLING_CYCLES;
  const statuses = metaQuery.data?.data.statuses ?? SUBSCRIPTION_STATUSES;
  const providerList = metaQuery.data?.data.providers;

  const providerOptions = useMemo(
    () => (providerList ?? []).map((p) => ({ value: p, label: p })),
    [providerList],
  );

  const columns: DataTableColumn<Subscription>[] = useMemo(() => {
    const cols: DataTableColumn<Subscription>[] = [
      {
        key: 'subscription_name',
        header: 'Subscription',
        sortable: true,
        sortKey: 'subscription_name',
        mobileRole: 'primary',
        cellClassName: 'py-1.5',
        render: (row) => (
          <div className="min-w-0 leading-tight">
            <p className="truncate font-medium text-ink">{row.subscription_name}</p>
            <p className="truncate text-caption text-secondary">{row.service_provider}</p>
          </div>
        ),
      },
      {
        key: 'subscription_category',
        header: 'Category',
        mobileRole: 'hidden',
        render: (row) => row.subscription_category,
      },
      {
        key: 'subscription_cost',
        header: 'Cost',
        align: 'right',
        mono: true,
        sortable: true,
        sortKey: 'subscription_cost',
        mobileRole: 'meta',
        render: (row) => (
          <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
            <MoneyText value={row.subscription_cost} />
            <span className="font-sans text-caption text-secondary">
              {CYCLE_UNIT_LABELS[row.billing_cycle]}
            </span>
          </span>
        ),
      },
    ];

    if (showMonthlyEq) {
      cols.push({
        key: 'monthly_equivalent',
        header: 'Monthly Eq.',
        align: 'right',
        mono: true,
        sortable: true,
        sortKey: 'monthly_equivalent',
        mobileRole: 'hidden',
        render: (row) => (
          <MoneyText
            value={row.monthly_equivalent_cost}
            className={row.excluded_from_totals ? 'text-tertiary' : undefined}
          />
        ),
      });
    }

    cols.push(
      {
        key: 'next_renewal_date',
        header: 'Next Renewal',
        sortable: true,
        sortKey: 'next_renewal_date',
        mobileRole: 'meta',
        cellClassName: 'py-1.5',
        render: (row) => renderRenewalCell(row),
      },
      {
        key: 'utilization',
        header: 'License Utilization',
        sortable: true,
        sortKey: 'utilization',
        mobileRole: 'meta',
        render: (row) => {
          const pct = Math.min(100, Math.max(0, row.license_utilization_percent));
          const pctText = formatPercentCompact(row.license_utilization_percent);
          return (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <div
                aria-hidden="true"
                className="relative h-2 w-[80px] shrink-0 overflow-hidden rounded-full bg-hairline"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-150',
                    row.low_utilization ? 'bg-warn' : 'bg-accent',
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span
                className={cn(
                  'whitespace-nowrap font-mono text-caption tabular-nums',
                  row.low_utilization ? 'font-medium text-warn' : 'text-ink',
                )}
              >
                {row.used_licenses}/{row.total_licenses} · {pctText}
              </span>
              {row.low_utilization && <Badge tone="warn">Low</Badge>}
            </div>
          );
        },
      },
      {
        key: 'auto_renewal',
        header: 'Auto-renew',
        mobileRole: 'hidden',
        render: (row) => (
          <span className={row.auto_renewal ? 'text-ink' : 'text-secondary'}>
            {row.auto_renewal ? 'Yes' : 'No'}
          </span>
        ),
      },
      {
        key: 'subscription_status',
        header: 'Status',
        mobileRole: 'status',
        render: (row) => (
          <StatusDot
            tone={getStatusTone(row.subscription_status)}
            label={row.subscription_status}
          />
        ),
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        width: '56px',
        mobileRole: 'hidden',
        render: (row) => (
          <DropdownMenu>
            <DropdownMenuTrigger>
              <IconButton
                variant="ghost"
                size="sm"
                aria-label={`Actions for ${row.subscription_name}`}
                onClick={(event) => event.stopPropagation()}
              >
                <MoreHorizontal size={15} strokeWidth={1.5} />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => navigate(`/subscriptions/${row.id}`)}>
                <Eye size={14} strokeWidth={1.5} className="text-secondary" />
                <span>View</span>
              </DropdownMenuItem>
              {canWrite && (
                <>
                  <DropdownMenuItem onSelect={() => navigate(`/subscriptions/${row.id}?edit=1`)}>
                    <Pencil size={14} strokeWidth={1.5} className="text-secondary" />
                    <span>Edit</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={row.subscription_status !== 'Active'}
                    onSelect={() =>
                      setRenewTarget({ subscription: row, key: createIdempotencyKey() })
                    }
                  >
                    <RefreshCw size={14} strokeWidth={1.5} className="text-secondary" />
                    <span>Renew</span>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    );

    return cols;
  }, [canWrite, navigate, showMonthlyEq]);

  const errorMessage =
    subscriptionsQuery.error instanceof ApiError
      ? subscriptionsQuery.error.message
      : subscriptionsQuery.error instanceof Error
        ? subscriptionsQuery.error.message
        : null;

  const sortCombined = `${resolvedSort}:${order}`;
  const sortSelectValue = SORT_MENU_OPTIONS.some((opt) => opt.value === sortCombined)
    ? sortCombined
    : 'subscription_name:asc';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Subscriptions"
        description="Recurring software spend, license utilization, and renewal tracking."
        actions={
          <>
            <Button
              variant="secondary"
              loading={csvExport.isDownloading}
              leftIcon={<Download size={14} strokeWidth={1.5} />}
              onClick={() =>
                void csvExport.download(
                  () => subscriptionsApi.exportCsv({ ...listParams }),
                  'Subscriptions',
                )
              }
            >
              Export CSV
            </Button>
            {canWrite && (
              <Button
                variant="primary"
                leftIcon={<Plus size={15} strokeWidth={1.75} />}
                onClick={() => navigate('/subscriptions/new')}
              >
                New subscription
              </Button>
            )}
          </>
        }
      />

      <FilterBar
        searchValue={q}
        onSearchChange={setSearch}
        searchPlaceholder="Search subscription or provider"
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearFilters}
      >
        <div className="w-full sm:w-[136px]">
          <Select
            aria-label="Filter by status"
            value={filters.status}
            onValueChange={(value) => setFilter('status', value)}
            options={[
              { value: '', label: 'All statuses' },
              ...statuses.map((st) => ({ value: st, label: st })),
            ]}
          />
        </div>

        <div className="w-full sm:w-[146px]">
          <Select
            aria-label="Filter by billing cycle"
            value={filters.billing_cycle}
            onValueChange={(value) => setFilter('billing_cycle', value)}
            options={[
              { value: '', label: 'All cycles' },
              ...cycles.map((c) => ({ value: c, label: c })),
            ]}
          />
        </div>

        <div className="w-full sm:w-[172px]">
          <Select
            aria-label="Filter by category"
            value={filters.category}
            onValueChange={(value) => setFilter('category', value)}
            options={[
              { value: '', label: 'All categories' },
              ...categories.map((cat) => ({ value: cat, label: cat })),
            ]}
          />
        </div>

        <div className="w-full sm:w-[172px]">
          <Combobox
            aria-label="Filter by provider"
            value={filters.provider}
            onValueChange={(value) => setFilter('provider', value)}
            options={providerOptions}
            loading={metaQuery.isLoading}
            placeholder="All providers"
            searchPlaceholder="Search providers"
          />
        </div>

        <div className="w-full sm:w-[144px]">
          <Select
            aria-label="Filter by auto-renew"
            value={filters.auto_renewal}
            onValueChange={(value) => setFilter('auto_renewal', value)}
            options={[
              { value: '', label: 'Auto-renew: All' },
              { value: 'true', label: 'Auto-renew: Yes' },
              { value: 'false', label: 'Auto-renew: No' },
            ]}
          />
        </div>

        <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-sm border border-control bg-surface px-2.5 text-table text-ink">
          <Switch
            aria-label="Low utilization only"
            checked={filters.low_utilization === 'true'}
            onCheckedChange={(checked) => setFilter('low_utilization', checked ? 'true' : '')}
          />
          <span className="whitespace-nowrap text-caption font-medium text-secondary">
            Low usage (&lt;50%)
          </span>
        </label>

        <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-sm border border-control bg-surface px-2.5 text-table text-ink">
          <Switch
            aria-label="Renewing within 30 days"
            checked={Boolean(filters.renewing_within_days)}
            onCheckedChange={(checked) => setFilter('renewing_within_days', checked ? '30' : '')}
          />
          <span className="whitespace-nowrap text-caption font-medium text-secondary">
            Renewing (30d)
          </span>
        </label>

        <div className="w-full sm:w-[196px]">
          <Select
            aria-label="Sort subscriptions"
            value={sortSelectValue}
            onValueChange={(value) => {
              const [nextSort, nextOrder] = value.split(':') as [string, SortOrder];
              if (nextSort && (nextOrder === 'asc' || nextOrder === 'desc')) {
                setSort(nextSort, nextOrder);
              }
            }}
            options={SORT_MENU_OPTIONS}
          />
        </div>
      </FilterBar>

      <div className="rounded-md border border-hairline bg-surface">
        {/* Sticky active recurring totals summary bar */}
        <div className="sticky top-14 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-subtle px-4 py-2.5 lg:top-0">
          <div className="text-table text-ink" aria-live="polite">
            {totalsQuery.isLoading ? (
              <Skeleton className="h-4 w-80" />
            ) : totals ? (
              <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span>
                  Showing{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {totals.active_count}
                  </span>{' '}
                  active {totals.active_count === 1 ? 'subscription' : 'subscriptions'}
                </span>
                <span className="text-tertiary" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono font-medium tabular-nums">
                  <MoneyText value={totals.monthly_total} />
                </span>
                <span className="text-secondary">/ month</span>
                <span className="text-tertiary" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono font-medium tabular-nums">
                  <MoneyText value={totals.annual_total} />
                </span>
                <span className="text-secondary">/ year</span>
              </span>
            ) : (
              <span className="text-caption text-secondary">
                Active recurring totals unavailable
              </span>
            )}
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Columns3 size={13} strokeWidth={1.5} />}
              >
                Columns
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Optional columns</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setShowMonthlyEq((prev) => !prev)}>
                <span className="inline-flex h-4 w-4 items-center justify-center">
                  {showMonthlyEq && <Check size={14} strokeWidth={2} className="text-accent" />}
                </span>
                <span>Monthly Equivalent</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <DataTable
          columns={columns}
          rows={subscriptions}
          getRowKey={(row) => row.id}
          loading={subscriptionsQuery.isLoading}
          error={errorMessage}
          onRetry={() => void subscriptionsQuery.refetch()}
          sort={resolvedSort}
          order={order}
          onSortChange={setSort}
          onRowClick={(row) => navigate(`/subscriptions/${row.id}`)}
          meta={meta}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          emptyState={
            hasActiveFilters ? (
              <EmptyState
                icon={Layers}
                title="No subscriptions match these filters."
                description="Adjust search terms, status, billing cycle, or usage filters to see matching plans."
                action={
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Layers}
                title="No subscriptions recorded yet."
                description="Add your first software or cloud subscription to track renewals and seat usage."
                action={
                  canWrite ? (
                    <Button variant="primary" onClick={() => navigate('/subscriptions/new')}>
                      New subscription
                    </Button>
                  ) : undefined
                }
              />
            )
          }
        />
      </div>

      <RenewSubscriptionDialog
        subscription={renewTarget?.subscription ?? null}
        idempotencyKey={renewTarget?.key ?? ''}
        open={renewTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setRenewTarget(null);
        }}
      />
    </div>
  );
}
