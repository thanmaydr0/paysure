import { useState, type MouseEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { subscriptionsApi } from '@/api';
import { useCan } from '@/auth/auth-context';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  MoneyText,
  Panel,
  Skeleton,
  StatusDot,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatRelativeDays } from '@/lib/format';
import type { BillingCycle, UpcomingRenewalItem, UpcomingRenewalsResponse } from '@/types/api';

export interface NextScheduledRenewal {
  name: string;
  next_renewal_date: string;
}

export interface UpcomingRenewalsPanelProps {
  data: UpcomingRenewalsResponse | undefined;
  nextScheduled?: NextScheduledRenewal | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

const CYCLE_SHORT: Record<BillingCycle, string> = {
  Monthly: 'mo',
  Quarterly: 'qtr',
  'Half-Yearly': '6m',
  Yearly: 'yr',
};

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `renew-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isInteractive(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest('button, a'));
}

export function UpcomingRenewalsPanel({
  data,
  nextScheduled = null,
  loading,
  error,
  onRetry,
}: UpcomingRenewalsPanelProps) {
  const navigate = useNavigate();
  const canWrite = useCan('write');
  const queryClient = useQueryClient();
  const toast = useToast();

  const [pendingRenew, setPendingRenew] = useState<{
    item: UpcomingRenewalItem;
    key: string;
  } | null>(null);

  const renewMutation = useMutation({
    mutationFn: ({ id, key }: { id: number; key: string }) => subscriptionsApi.renew(id, key),
    onSuccess: async (response) => {
      const updated = response.data.subscription;
      setPendingRenew(null);
      toast.success(
        `${updated.subscription_name} renewed`,
        `Next renewal set to ${formatDate(updated.next_renewal_date)}.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['subscriptions'] }),
      ]);
    },
    onError: (caught) => {
      const message =
        caught instanceof ApiError ? caught.message : 'Unable to record subscription renewal.';
      toast.error('Renewal failed', message);
    },
  });

  function openRenewConfirm(item: UpcomingRenewalItem, event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    setPendingRenew({ item, key: createIdempotencyKey() });
  }

  function renderSectionHeader(label: string, tone: 'danger' | 'neutral') {
    return (
      <tr
        className={cn(
          'border-b border-hairline',
          tone === 'danger' ? 'bg-danger-tint/70' : 'bg-subtle',
        )}
      >
        <th
          colSpan={canWrite ? 6 : 5}
          scope="colgroup"
          className={cn(
            'px-2.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em]',
            tone === 'danger' ? 'text-danger' : 'text-secondary',
          )}
        >
          {label}
        </th>
      </tr>
    );
  }

  function renderDesktopRow(item: UpcomingRenewalItem, isOverdue: boolean) {
    return (
      <tr
        key={item.id}
        tabIndex={0}
        onClick={(e) => {
          if (!isInteractive(e.target)) navigate(`/subscriptions/${item.id}`);
        }}
        onKeyDown={(e) => {
          if (!isInteractive(e.target) && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            navigate(`/subscriptions/${item.id}`);
          }
        }}
        className={cn(
          'h-[46px] cursor-pointer border-b border-hairline transition-colors hover:bg-subtle',
          isOverdue && 'bg-danger-tint/25 hover:bg-danger-tint/45',
        )}
      >
        <td className="px-2.5 text-table font-medium text-ink">
          <span className="block truncate">{item.name}</span>
          {isOverdue && <StatusDot tone="danger" label="Overdue" className="text-caption" />}
        </td>
        <td className="whitespace-nowrap px-2.5 text-table text-secondary">{item.provider}</td>
        <td className="whitespace-nowrap px-2.5 text-table">
          <span className="block font-mono tabular-nums text-ink">
            {formatDate(item.next_renewal_date)}
          </span>
          <span
            className={cn(
              'block text-caption tabular-nums',
              isOverdue ? 'font-medium text-danger' : 'text-secondary',
            )}
          >
            {formatRelativeDays(item.days_until)}
          </span>
        </td>
        <td className="whitespace-nowrap px-2.5 text-right font-mono text-table tabular-nums text-ink">
          <MoneyText value={item.cost} />
          <span className="text-caption text-secondary">/{CYCLE_SHORT[item.billing_cycle]}</span>
        </td>
        <td className="whitespace-nowrap px-2.5 text-table text-secondary">
          {item.auto_renewal ? 'Yes' : 'No'}
        </td>
        {canWrite && (
          <td className="whitespace-nowrap px-2.5 text-right">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw size={12} strokeWidth={1.5} />}
              onClick={(event) => openRenewConfirm(item, event)}
            >
              Renew
            </Button>
          </td>
        )}
      </tr>
    );
  }

  function renderMobileCards(items: UpcomingRenewalItem[], isOverdue: boolean) {
    return items.map((item) => (
      <div
        key={item.id}
        tabIndex={0}
        onClick={(e) => {
          if (!isInteractive(e.target)) navigate(`/subscriptions/${item.id}`);
        }}
        onKeyDown={(e) => {
          if (!isInteractive(e.target) && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            navigate(`/subscriptions/${item.id}`);
          }
        }}
        className={cn(
          'cursor-pointer space-y-2 border-b border-hairline p-3.5 transition-colors hover:bg-subtle',
          isOverdue && 'bg-danger-tint/25',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-ink">{item.name}</p>
            <p className="text-caption text-secondary">{item.provider}</p>
          </div>
          {canWrite ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={(event) => openRenewConfirm(item, event)}
            >
              Renew
            </Button>
          ) : isOverdue ? (
            <StatusDot tone="danger" label="Overdue" />
          ) : null}
        </div>
        <div className="grid grid-cols-3 gap-2 text-caption">
          <div>
            <span className="block text-secondary">Renews</span>
            <span className="font-mono tabular-nums text-ink">
              {formatDate(item.next_renewal_date)}
            </span>
            <span className={cn('block', isOverdue ? 'font-medium text-danger' : 'text-secondary')}>
              {formatRelativeDays(item.days_until)}
            </span>
          </div>
          <div>
            <span className="block text-secondary">Cost / cycle</span>
            <span className="font-mono tabular-nums text-ink">
              <MoneyText value={item.cost} />/{CYCLE_SHORT[item.billing_cycle]}
            </span>
          </div>
          <div>
            <span className="block text-secondary">Auto-renew</span>
            <span className="text-ink">{item.auto_renewal ? 'Yes' : 'No'}</span>
          </div>
        </div>
      </div>
    ));
  }

  const overdueCount = data?.overdue.length ?? 0;
  const upcomingCount = data?.upcoming.length ?? 0;
  const isEmpty = !loading && !error && overdueCount === 0 && upcomingCount === 0;

  return (
    <Panel
      title="Upcoming Renewals"
      description="Active subscriptions overdue or renewing within the next 30 days."
      noPadding
      className="flex flex-col"
    >
      {error && !data ? (
        <div className="p-5">
          <ErrorState title="Unable to load upcoming renewals" message={error} onRetry={onRetry} />
        </div>
      ) : loading || !data ? (
        <div className="divide-y divide-hairline">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 px-4 py-3">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      ) : isEmpty ? (
        <EmptyState
          icon={CalendarClock}
          title="No renewals in the next 30 days."
          description={
            nextScheduled
              ? `Next scheduled renewal: ${formatDate(nextScheduled.next_renewal_date)} (${nextScheduled.name}).`
              : 'All active subscriptions are either renewed beyond 30 days or none are active.'
          }
          className="py-10"
        />
      ) : (
        <>
          <div className="sm:hidden">
            {overdueCount > 0 && (
              <>
                <div className="border-b border-danger-border bg-danger-tint/70 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-danger">
                  Overdue ({overdueCount})
                </div>
                {renderMobileCards(data.overdue, true)}
              </>
            )}
            {upcomingCount > 0 && (
              <>
                {overdueCount > 0 && (
                  <div className="border-b border-hairline bg-subtle px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-secondary">
                    Next 30 days ({upcomingCount})
                  </div>
                )}
                {renderMobileCards(data.upcoming, false)}
              </>
            )}
          </div>

          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse rounded-none text-left">
              <thead>
                <tr className="h-9 border-b border-hairline bg-subtle">
                  <th className="px-2.5 text-caption font-medium text-secondary">Subscription</th>
                  <th className="px-2.5 text-caption font-medium text-secondary">Provider</th>
                  <th className="px-2.5 text-caption font-medium text-secondary">Renews</th>
                  <th className="px-2.5 text-right text-caption font-medium text-secondary">
                    Cost / cycle
                  </th>
                  <th className="whitespace-nowrap px-2.5 text-caption font-medium text-secondary">
                    Auto-renew
                  </th>
                  {canWrite && (
                    <th className="px-2.5 text-right text-caption font-medium text-secondary">
                      Action
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {overdueCount > 0 && (
                  <>
                    {renderSectionHeader(`Overdue (${overdueCount})`, 'danger')}
                    {data.overdue.map((item) => renderDesktopRow(item, true))}
                  </>
                )}
                {upcomingCount > 0 && (
                  <>
                    {overdueCount > 0 &&
                      renderSectionHeader(`Next 30 days (${upcomingCount})`, 'neutral')}
                    {data.upcoming.map((item) => renderDesktopRow(item, false))}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingRenew)}
        onOpenChange={(open) => {
          if (!open && !renewMutation.isPending) setPendingRenew(null);
        }}
        title={pendingRenew ? `Renew ${pendingRenew.item.name}` : 'Renew subscription'}
        description={
          pendingRenew
            ? `Advance ${pendingRenew.item.name} (${pendingRenew.item.billing_cycle}) from ${formatDate(pendingRenew.item.next_renewal_date)} by one billing cycle and log the renewal in history.`
            : ''
        }
        confirmLabel="Confirm renewal"
        loading={renewMutation.isPending}
        onConfirm={() => {
          if (pendingRenew) {
            renewMutation.mutate({ id: pendingRenew.item.id, key: pendingRenew.key });
          }
        }}
      />
    </Panel>
  );
}
