import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { budgetsApi, dashboardApi, recommendationsApi, subscriptionsApi } from '@/api';
import { DashboardCharts } from '@/components/dashboard/DashboardCharts';
import { MetricStrip } from '@/components/dashboard/MetricStrip';
import { UpcomingRenewalsPanel } from '@/components/dashboard/UpcomingRenewalsPanel';
import { WarrantyExpiriesPanel } from '@/components/dashboard/WarrantyExpiriesPanel';
import { Button, PageHeader, Panel } from '@/components/ui';
import { ApiError } from '@/lib/api';
import {
  formatDashboardTimestamp,
  formatINR,
  formatMoneyStringsInText,
  formatMoneyFromMinorUnits,
  moneyToMinorUnits,
} from '@/lib/format';

function getErrorMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'The request could not be completed.';
}

export function DashboardPage() {
  const queryClient = useQueryClient();
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: ({ signal }) => dashboardApi.summary(signal),
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const expensesQuery = useQuery({
    queryKey: ['dashboard', 'expenses'],
    queryFn: ({ signal }) => dashboardApi.expenses(signal),
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const renewalsQuery = useQuery({
    queryKey: ['dashboard', 'upcoming-renewals'],
    queryFn: ({ signal }) => dashboardApi.upcomingRenewals(30, signal),
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const warrantiesQuery = useQuery({
    queryKey: ['dashboard', 'warranty-expiries'],
    queryFn: ({ signal }) => dashboardApi.warrantyExpiries(30, signal),
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const budgetQuery = useQuery({
    queryKey: ['budgets', 'comparison', 1],
    queryFn: ({ signal }) => budgetsApi.comparison(1, signal),
  });

  const recommendationsQuery = useQuery({
    queryKey: ['recommendations'],
    queryFn: ({ signal }) => recommendationsApi.get(signal),
  });

  const renewalsData = renewalsQuery.data?.data;
  const noUpcomingRenewals = Boolean(
    renewalsData && renewalsData.overdue.length === 0 && renewalsData.upcoming.length === 0,
  );

  const nextRenewalQuery = useQuery({
    queryKey: ['dashboard', 'next-renewal-fallback'],
    queryFn: ({ signal }) =>
      subscriptionsApi.list(
        { status: 'Active', sort: 'next_renewal_date', order: 'asc', page_size: 1 },
        signal,
      ),
    enabled: noUpcomingRenewals,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const nextScheduledSub = nextRenewalQuery.data?.data[0] ?? null;
  const nextScheduled = nextScheduledSub
    ? {
        name: nextScheduledSub.subscription_name,
        next_renewal_date: nextScheduledSub.next_renewal_date,
      }
    : null;

  async function handleRefresh() {
    setManualRefreshing(true);
    try {
      await queryClient.refetchQueries({ queryKey: ['dashboard'], type: 'active' });
    } finally {
      setManualRefreshing(false);
    }
  }

  const summary = summaryQuery.data?.data;
  const isAnyFetching =
    manualRefreshing ||
    summaryQuery.isFetching ||
    expensesQuery.isFetching ||
    renewalsQuery.isFetching ||
    warrantiesQuery.isFetching;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description="IT assets, active subscriptions, license utilization, and 30-day renewal windows."
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {summary?.generated_at && (
              <span className="font-mono text-caption tabular-nums text-secondary">
                Updated {formatDashboardTimestamp(summary.generated_at)}
              </span>
            )}
            <Button
              variant="secondary"
              size="sm"
              loading={isAnyFetching}
              leftIcon={<RefreshCw size={13} strokeWidth={1.5} />}
              onClick={() => void handleRefresh()}
            >
              Refresh
            </Button>
          </div>
        }
      />

      {/* 1. Ruled 3-band 12-metric strip */}
      <MetricStrip
        summary={summary}
        loading={summaryQuery.isLoading}
        error={getErrorMessage(summaryQuery.error)}
        onRetry={() => void summaryQuery.refetch()}
      />

      {/* 2. Five expense, distribution, and utilization charts */}
      <DashboardCharts
        expenses={expensesQuery.data?.data}
        loading={expensesQuery.isLoading}
        error={getErrorMessage(expensesQuery.error)}
        onRetry={() => void expensesQuery.refetch()}
      />

      {/* 3. Side-by-side operational tables (stacked below xl) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <UpcomingRenewalsPanel
            data={renewalsData}
            nextScheduled={nextScheduled}
            loading={renewalsQuery.isLoading}
            error={getErrorMessage(renewalsQuery.error)}
            onRetry={() => void renewalsQuery.refetch()}
          />
        </div>
        <div className="xl:col-span-5">
          <WarrantyExpiriesPanel
            data={warrantiesQuery.data?.data}
            loading={warrantiesQuery.isLoading}
            error={getErrorMessage(warrantiesQuery.error)}
            onRetry={() => void warrantiesQuery.refetch()}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Panel
          title="Budget vs Expense"
          description="Current month committed subscription run-rate."
          className="lg:col-span-6"
        >
          {budgetQuery.data?.data.months[0] ? (
            (() => {
              const latest = budgetQuery.data.data.months[0];
              const difference =
                moneyToMinorUnits(latest.budget) -
                moneyToMinorUnits(latest.committed_monthly_equivalent);
              const budgetAmount = moneyToMinorUnits(latest.budget);
              const runRate = moneyToMinorUnits(latest.committed_monthly_equivalent);
              const ratio =
                budgetAmount > 0n
                  ? Math.min(100, Math.max(0, Number((runRate * 10000n) / budgetAmount) / 100))
                  : 0;
              const variance = formatINR(
                formatMoneyFromMinorUnits(difference >= 0n ? difference : -difference),
              );
              return (
                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-mono text-section font-semibold tabular-nums text-ink">
                      {formatINR(latest.committed_monthly_equivalent)}
                    </span>
                    <span className="text-caption text-secondary">
                      of {formatINR(latest.budget)}
                    </span>
                  </div>
                  <div className="h-2 border border-hairline bg-subtle">
                    <div
                      className={`h-full ${difference >= 0n ? 'bg-accent' : 'bg-danger'}`}
                      style={{ width: `${ratio}%` }}
                    />
                  </div>
                  <p
                    className={`text-caption font-medium ${difference >= 0n ? 'text-ok' : 'text-danger'}`}
                  >
                    {difference >= 0n ? `${variance} under budget` : `${variance} over budget`}
                  </p>
                  <Link
                    to="/budgets"
                    className="text-caption font-medium text-accent hover:underline"
                  >
                    View budgets →
                  </Link>
                </div>
              );
            })()
          ) : (
            <p role="status" className="text-table text-secondary">
              Budget data unavailable.
            </p>
          )}
        </Panel>
        <Panel
          title="Recommendations"
          description="Highest priority subscription savings suggestions."
          actions={
            <Link
              to="/recommendations"
              className="text-caption font-medium text-accent hover:underline"
            >
              View all
            </Link>
          }
          className="lg:col-span-6"
        >
          {recommendationsQuery.isLoading ? (
            <p role="status" className="text-table text-secondary">
              Loading recommendations…
            </p>
          ) : (recommendationsQuery.data?.data.items ?? []).slice(0, 5).length > 0 ? (
            <ul className="divide-y divide-hairline">
              {(recommendationsQuery.data?.data.items ?? []).slice(0, 5).map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-table font-medium text-ink">{item.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-caption text-secondary">
                      {formatMoneyStringsInText(item.explanation)}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-caption tabular-nums text-ink">
                    {item.estimated_monthly_saving ? formatINR(item.estimated_monthly_saving) : '—'}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-table text-secondary">No recommendations are available.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
