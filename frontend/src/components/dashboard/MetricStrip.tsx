import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, MoneyText, Panel, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatINR } from '@/lib/format';
import type { DashboardSummary } from '@/types/api';

interface MetricItem {
  key: string;
  label: string;
  value: ReactNode;
  note: string;
  to: string;
  warn?: boolean;
}

interface MetricBand {
  title: string;
  colsClass: string;
  metrics: MetricItem[];
}

export interface MetricStripProps {
  summary: DashboardSummary | undefined;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

function renderMoneyFigure(rawValue: string): ReactNode {
  const numeric = Number(rawValue);
  const useCompact = Number.isFinite(numeric) && Math.abs(numeric) >= 10_000_000;
  return <MoneyText value={rawValue} compact={useCompact} />;
}

export function MetricStrip({ summary, loading, error, onRetry }: MetricStripProps) {
  if (error && !summary) {
    return (
      <Panel title="Summary">
        <ErrorState title="Unable to load summary metrics" message={error} onRetry={onRetry} />
      </Panel>
    );
  }

  if (loading || !summary) {
    return (
      <Panel noPadding aria-label="Loading summary metrics">
        <div className="divide-y divide-hairline">
          {[
            {
              title: 'Assets',
              count: 5,
              grid: 'sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5',
              lastSpan: 'sm:col-span-2 md:col-span-2 xl:col-span-1',
            },
            {
              title: 'Subscriptions',
              count: 4,
              grid: 'sm:grid-cols-2 xl:grid-cols-4',
              lastSpan: '',
            },
            { title: 'Attention', count: 3, grid: 'sm:grid-cols-3', lastSpan: '' },
          ].map((band) => (
            <div key={band.title}>
              <div className="border-b border-hairline bg-subtle px-4 py-1.5">
                <Skeleton className="h-3 w-20" />
              </div>
              <div className={cn('grid grid-cols-1 gap-px bg-hairline', band.grid)}>
                {Array.from({ length: band.count }).map((_, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      'space-y-2 bg-surface px-4 py-3.5',
                      band.lastSpan && idx === band.count - 1 && band.lastSpan,
                    )}
                  >
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-8 w-24" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Panel>
    );
  }

  const unusedCostNumeric = Number(summary.monthly_unused_license_cost);
  const purchaseExRetired = formatINR(summary.purchase_value_excluding_retired, {
    hideZeroDecimals: true,
  });

  const bands: MetricBand[] = [
    {
      title: 'Assets',
      colsClass: 'sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5',
      metrics: [
        {
          key: 'total-assets',
          label: 'Total IT Assets',
          value: summary.total_assets,
          note:
            summary.retired_assets > 0
              ? `${summary.retired_assets} retired included`
              : 'All inventory statuses',
          to: '/assets',
        },
        {
          key: 'assigned-assets',
          label: 'Assigned',
          value: summary.assigned_assets,
          note: `of ${summary.total_assets} total`,
          to: '/assets?status=Assigned',
        },
        {
          key: 'available-assets',
          label: 'Available',
          value: summary.available_assets,
          note: 'Ready to assign',
          to: '/assets?status=Available',
        },
        {
          key: 'maintenance-assets',
          label: 'Under Maintenance',
          value: summary.assets_under_maintenance,
          note: 'In diagnostics or repair',
          to: '/assets?status=Under+Maintenance',
        },
        {
          key: 'total-purchase-value',
          label: 'Total Purchase Value',
          value: renderMoneyFigure(summary.total_asset_purchase_value),
          note: `Active ex-retired: ${purchaseExRetired}`,
          to: '/assets',
        },
      ],
    },
    {
      title: 'Subscriptions',
      colsClass: 'sm:grid-cols-2 xl:grid-cols-4',
      metrics: [
        {
          key: 'active-subscriptions',
          label: 'Active',
          value: summary.active_subscriptions,
          note: 'Included in recurring spend',
          to: '/subscriptions?status=Active',
        },
        {
          key: 'monthly-expenses',
          label: 'Monthly Expenses',
          value: renderMoneyFigure(summary.monthly_subscription_expense),
          note: 'Active monthly equivalent',
          to: '/subscriptions?status=Active',
        },
        {
          key: 'annual-expenses',
          label: 'Annual Expenses',
          value: renderMoneyFigure(summary.annual_subscription_expense),
          note: '12-month run rate',
          to: '/subscriptions?status=Active',
        },
        {
          key: 'renewing-30',
          label: 'Renewing within 30 days',
          value: summary.subscriptions_renewing_within_30_days,
          note:
            summary.overdue_subscription_renewals > 0
              ? `Plus ${summary.overdue_subscription_renewals} overdue`
              : 'IST 30-day window',
          to: '/subscriptions?status=Active&renewing_within_days=30',
        },
      ],
    },
    {
      title: 'Attention',
      colsClass: 'sm:grid-cols-3',
      metrics: [
        {
          key: 'warranty-30',
          label: 'Warranty expiring within 30 days',
          value: summary.assets_warranty_expiring_within_30_days,
          note: 'Excludes retired assets',
          to: '/assets?warranty_expiring_within_days=30',
          warn: summary.assets_warranty_expiring_within_30_days > 0,
        },
        {
          key: 'unused-licenses',
          label: 'Total Unused Licenses',
          value: summary.total_unused_licenses,
          note:
            summary.low_utilization_subscriptions > 0
              ? `${summary.low_utilization_subscriptions} plans below 50% usage`
              : 'Across active subscriptions',
          to: '/subscriptions?status=Active&low_utilization=true',
          warn: summary.total_unused_licenses > 0,
        },
        {
          key: 'unused-license-cost',
          label: 'Monthly Unused License Cost',
          value: renderMoneyFigure(summary.monthly_unused_license_cost),
          note: 'Estimated; not actual savings',
          to: '/subscriptions?status=Active&low_utilization=true',
          warn: Number.isFinite(unusedCostNumeric) && unusedCostNumeric > 0,
        },
      ],
    },
  ];

  return (
    <Panel noPadding className="overflow-hidden">
      <div className="divide-y divide-hairline">
        {bands.map((band) => (
          <section key={band.title} aria-label={`${band.title} metrics`}>
            <div className="flex items-center justify-between border-b border-hairline bg-subtle px-4 py-1.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-secondary">
                {band.title}
              </h2>
            </div>

            <div className={cn('grid grid-cols-1 gap-px bg-hairline', band.colsClass)}>
              {band.metrics.map((metric, idx) => (
                <Link
                  key={metric.key}
                  to={metric.to}
                  className={cn(
                    'group flex flex-col justify-between gap-2 bg-surface px-4 py-3.5 transition-colors duration-100 hover:bg-subtle',
                    band.metrics.length === 5 &&
                      idx === 4 &&
                      'sm:col-span-2 md:col-span-2 xl:col-span-1',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-caption font-medium text-secondary">{metric.label}</span>
                    <ArrowUpRight
                      size={13}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-tertiary opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    />
                  </div>

                  <div
                    className={cn(
                      'font-mono text-kpi font-semibold tabular-nums tracking-tight',
                      metric.warn ? 'text-warn' : 'text-ink',
                    )}
                  >
                    {metric.value}
                  </div>

                  <p className="text-caption text-secondary">{metric.note}</p>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Panel>
  );
}
