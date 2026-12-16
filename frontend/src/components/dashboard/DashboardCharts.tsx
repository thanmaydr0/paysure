import { useEffect, useState } from 'react';
import { BarChart3, Layers, Laptop } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CHART_AXIS_LINE,
  CHART_AXIS_TICK,
  CHART_GRID_PROPS,
  CHART_PALETTE,
  ChartLegend,
  ChartTooltip,
  EmptyState,
  ErrorState,
  Panel,
  Skeleton,
  Tooltip,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatINR, formatINRCompact } from '@/lib/format';
import type { DashboardExpenses } from '@/types/api';

export interface DashboardChartsProps {
  expenses: DashboardExpenses | undefined;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

const STATUS_COLOR_MAP: Record<string, string> = {
  Assigned: '#2D5A7B',
  Available: '#2F6B3F',
  'Under Maintenance': '#9A6200',
  Retired: '#8A867B',
};

const ASSET_CATEGORY_SHORT: Record<string, string> = {
  'Mobile Phone': 'Mobile',
  'Networking Equipment': 'Network',
  Accessories: 'Access.',
};

function formatUtilizationPct(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

function useIsCompactViewport(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (event: MediaQueryListEvent) => setCompact(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return compact;
}

export function DashboardCharts({ expenses, loading, error, onRetry }: DashboardChartsProps) {
  const isCompact = useIsCompactViewport();
  if (error && !expenses) {
    return (
      <Panel title="Expense & Inventory Breakdown">
        <ErrorState
          title="Unable to load expense and distribution charts"
          message={error}
          onRetry={onRetry}
        />
      </Panel>
    );
  }

  if (loading || !expenses) {
    return (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12" aria-label="Loading dashboard charts">
        <Panel title="Subscription Expense by Category" className="xl:col-span-6">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        </Panel>
        <Panel title="Monthly Spend by Provider" className="xl:col-span-6">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-5 w-full" />
            ))}
          </div>
        </Panel>
        <Panel title="Assets by Status" className="xl:col-span-12">
          <Skeleton className="h-7 w-full" />
          <div className="mt-3 flex gap-4">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-3.5 w-28" />
          </div>
        </Panel>
        <Panel title="Assets by Category" className="xl:col-span-6">
          <Skeleton className="h-[220px] w-full" />
        </Panel>
        <Panel title="License Utilization" className="xl:col-span-6">
          <div className="space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        </Panel>
      </div>
    );
  }

  const categoryChartData = expenses.by_category.map((row) => ({
    ...row,
    monthlyNum: Number(row.monthly_cost),
    labelText: formatINRCompact(row.monthly_cost),
  }));

  const providerChartData = expenses.by_provider.map((row) => ({
    ...row,
    monthlyNum: Number(row.monthly_cost),
    labelText: formatINRCompact(row.monthly_cost),
  }));

  const assetCategoryData = expenses.assets_by_category.map((row) => ({
    ...row,
    shortLabel: ASSET_CATEGORY_SHORT[row.label] ?? row.label,
  }));

  const totalAssetsCount = expenses.assets_by_status.reduce((sum, item) => sum + item.count, 0);
  const categoryChartHeight = Math.max(220, categoryChartData.length * 34 + 20);
  const providerChartHeight = Math.max(220, providerChartData.length * 34 + 20);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
      {/* 1. Subscription expense by category (horizontal bars) */}
      <Panel
        title="Subscription Expense by Category"
        description="Monthly equivalent spend across active subscriptions."
        className="xl:col-span-6"
      >
        {categoryChartData.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No active subscription expenses"
            description="Add an active subscription to view category spend."
            className="py-8"
          />
        ) : (
          <>
            <div style={{ height: categoryChartHeight }} className="w-full">
              <ResponsiveContainer width="100%" height={categoryChartHeight}>
                <BarChart
                  data={categoryChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 72, left: 4, bottom: 4 }}
                >
                  <CartesianGrid {...CHART_GRID_PROPS} horizontal={false} vertical />
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="category"
                    width={isCompact ? 124 : 156}
                    tick={{ ...CHART_AXIS_TICK, fontSize: isCompact ? 11 : 12 }}
                    axisLine={CHART_AXIS_LINE}
                    tickLine={false}
                  />
                  <RechartsTooltip
                    cursor={{ fill: '#FBFAF7' }}
                    content={({ active, payload }) => {
                      const item = payload?.[0]?.payload as
                        (typeof categoryChartData)[number] | undefined;
                      if (!active || !item) return null;
                      return (
                        <ChartTooltip
                          active
                          label={item.category}
                          payload={[
                            {
                              name: `Monthly (${item.subscription_count})`,
                              value: item.monthly_cost,
                              color: CHART_PALETTE[0],
                            },
                            {
                              name: 'Annual',
                              value: item.annual_cost,
                              color: CHART_PALETTE[1],
                            },
                          ]}
                          formatValue={(val) => formatINR(val)}
                        />
                      );
                    }}
                  />
                  <Bar
                    dataKey="monthlyNum"
                    fill={CHART_PALETTE[0]}
                    barSize={18}
                    radius={[0, 3, 3, 0]}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey="labelText"
                      position="right"
                      style={{
                        fill: '#1B1B18',
                        fontSize: 11,
                        fontFamily: 'IBM Plex Mono, monospace',
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <table className="sr-only table-fixed w-px min-w-0">
              <caption>Subscription expense by category</caption>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Monthly Cost</th>
                  <th>Annual Cost</th>
                  <th>Subscriptions</th>
                </tr>
              </thead>
              <tbody>
                {expenses.by_category.map((row) => (
                  <tr key={row.category}>
                    <td>{row.category}</td>
                    <td>{formatINR(row.monthly_cost)}</td>
                    <td>{formatINR(row.annual_cost)}</td>
                    <td>{row.subscription_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Panel>

      {/* 2. Monthly equivalent by provider (top 8 + Other) */}
      <Panel
        title="Monthly Spend by Provider"
        description="Top service providers by active monthly equivalent cost."
        className="xl:col-span-6"
      >
        {providerChartData.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No provider spend recorded"
            description="Active subscription providers will appear here once configured."
            className="py-8"
          />
        ) : (
          <>
            <div style={{ height: providerChartHeight }} className="w-full">
              <ResponsiveContainer width="100%" height={providerChartHeight}>
                <BarChart
                  data={providerChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 72, left: 4, bottom: 4 }}
                >
                  <CartesianGrid {...CHART_GRID_PROPS} horizontal={false} vertical />
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="provider"
                    width={isCompact ? 116 : 136}
                    tick={{ ...CHART_AXIS_TICK, fontSize: isCompact ? 11 : 12 }}
                    axisLine={CHART_AXIS_LINE}
                    tickLine={false}
                  />
                  <RechartsTooltip
                    cursor={{ fill: '#FBFAF7' }}
                    content={({ active, payload }) => {
                      const item = payload?.[0]?.payload as
                        (typeof providerChartData)[number] | undefined;
                      if (!active || !item) return null;
                      return (
                        <ChartTooltip
                          active
                          label={item.provider}
                          payload={[
                            {
                              name: `Monthly (${item.subscription_count})`,
                              value: item.monthly_cost,
                              color:
                                item.provider === 'Other' ? CHART_PALETTE[5] : CHART_PALETTE[1],
                            },
                            {
                              name: 'Annual',
                              value: item.annual_cost,
                              color: CHART_PALETTE[0],
                            },
                          ]}
                          formatValue={(val) => formatINR(val)}
                        />
                      );
                    }}
                  />
                  <Bar
                    dataKey="monthlyNum"
                    barSize={18}
                    radius={[0, 3, 3, 0]}
                    isAnimationActive={false}
                  >
                    {providerChartData.map((entry) => (
                      <Cell
                        key={entry.provider}
                        fill={entry.provider === 'Other' ? CHART_PALETTE[5] : CHART_PALETTE[1]}
                      />
                    ))}
                    <LabelList
                      dataKey="labelText"
                      position="right"
                      style={{
                        fill: '#1B1B18',
                        fontSize: 11,
                        fontFamily: 'IBM Plex Mono, monospace',
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <table className="sr-only table-fixed w-px min-w-0">
              <caption>Monthly subscription spend by provider</caption>
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Monthly Cost</th>
                  <th>Annual Cost</th>
                  <th>Subscriptions</th>
                </tr>
              </thead>
              <tbody>
                {expenses.by_provider.map((row) => (
                  <tr key={row.provider}>
                    <td>{row.provider}</td>
                    <td>{formatINR(row.monthly_cost)}</td>
                    <td>{formatINR(row.annual_cost)}</td>
                    <td>{row.subscription_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Panel>

      {/* 3. Assets by status (single stacked horizontal bar with legend) */}
      <Panel
        title="Assets by Status"
        description={
          totalAssetsCount > 0
            ? `${totalAssetsCount} total assets distributed across operational statuses.`
            : 'Asset status distribution across company hardware.'
        }
        className="xl:col-span-12"
      >
        {totalAssetsCount === 0 ? (
          <EmptyState
            icon={Laptop}
            title="No IT assets registered"
            description="Register company hardware to track assignment and status distribution."
            className="py-6"
          />
        ) : (
          <div className="space-y-3">
            <div
              className="flex h-7 w-full overflow-hidden rounded-sm border border-hairline bg-canvas"
              role="group"
              aria-label={expenses.assets_by_status.map((s) => `${s.label}: ${s.count}`).join(', ')}
            >
              {expenses.assets_by_status
                .filter((segment) => segment.count > 0)
                .map((segment, index) => {
                  const pct = (segment.count / totalAssetsCount) * 100;
                  const fill = STATUS_COLOR_MAP[segment.label] ?? CHART_PALETTE[0];
                  return (
                    <Tooltip
                      key={segment.label}
                      content={
                        <div className="space-y-0.5">
                          <p className="font-medium">{segment.label}</p>
                          <p className="font-mono tabular-nums">
                            {segment.count} assets · {formatINR(segment.purchase_value)}
                          </p>
                        </div>
                      }
                    >
                      <Link
                        to={`/assets?status=${encodeURIComponent(segment.label)}`}
                        aria-label={`${segment.label}: ${segment.count} assets`}
                        style={{ width: `${pct}%`, backgroundColor: fill }}
                        className={cn(
                          'flex h-full items-center justify-center text-[11px] font-medium text-white transition-opacity hover:opacity-90',
                          index > 0 && 'border-l border-surface',
                        )}
                      >
                        {pct >= 8 ? (
                          <span className="font-mono tabular-nums">{segment.count}</span>
                        ) : null}
                      </Link>
                    </Tooltip>
                  );
                })}
            </div>

            <ChartLegend
              items={expenses.assets_by_status.map((segment) => ({
                label: segment.label,
                color: STATUS_COLOR_MAP[segment.label] ?? CHART_PALETTE[0],
                value: `${segment.count} (${formatINR(segment.purchase_value, { hideZeroDecimals: true })})`,
              }))}
            />

            <table className="sr-only table-fixed w-px min-w-0">
              <caption>Assets by status</caption>
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Count</th>
                  <th>Purchase Value</th>
                </tr>
              </thead>
              <tbody>
                {expenses.assets_by_status.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td>{row.count}</td>
                    <td>{formatINR(row.purchase_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* 4. Assets by category (vertical bars) */}
      <Panel
        title="Assets by Category"
        description="Hardware count and purchase value across asset categories."
        className="xl:col-span-6"
      >
        {totalAssetsCount === 0 ? (
          <EmptyState
            icon={Laptop}
            title="No hardware categories populated"
            description="Category counts will populate when IT assets are added."
            className="py-8"
          />
        ) : (
          <>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height={250}>
                <BarChart
                  data={assetCategoryData}
                  margin={{ top: 20, right: 8, left: 0, bottom: isCompact ? 18 : 4 }}
                >
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis
                    dataKey="shortLabel"
                    interval={0}
                    angle={isCompact ? -35 : 0}
                    textAnchor={isCompact ? 'end' : 'middle'}
                    height={isCompact ? 54 : 30}
                    tick={{ ...CHART_AXIS_TICK, fontSize: isCompact ? 11 : 12 }}
                    axisLine={CHART_AXIS_LINE}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={CHART_AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <RechartsTooltip
                    cursor={{ fill: '#FBFAF7' }}
                    content={({ active, payload }) => {
                      const item = payload?.[0]?.payload as
                        (typeof assetCategoryData)[number] | undefined;
                      if (!active || !item) return null;
                      return (
                        <ChartTooltip
                          active
                          label={item.label}
                          payload={[
                            {
                              name: 'Assets',
                              value: item.count,
                              color: CHART_PALETTE[0],
                            },
                            {
                              name: 'Purchase value',
                              value: formatINR(item.purchase_value),
                              color: CHART_PALETTE[1],
                            },
                          ]}
                        />
                      );
                    }}
                  />
                  <Bar
                    dataKey="count"
                    fill={CHART_PALETTE[0]}
                    barSize={28}
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  >
                    <LabelList
                      dataKey="count"
                      position="top"
                      style={{
                        fill: '#1B1B18',
                        fontSize: 11,
                        fontFamily: 'IBM Plex Mono, monospace',
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <table className="sr-only table-fixed w-px min-w-0">
              <caption>Assets by category</caption>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Count</th>
                  <th>Purchase Value</th>
                </tr>
              </thead>
              <tbody>
                {expenses.assets_by_category.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td>{row.count}</td>
                    <td>{formatINR(row.purchase_value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Panel>

      {/* 5. License utilization (rows with 50% marker line; <50% in warn) */}
      <Panel
        title="License Utilization"
        description="Active seat usage against purchased licenses. Plans below 50% are flagged."
        className="xl:col-span-6"
      >
        {expenses.license_utilization.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No active licenses to track"
            description="Seat utilization rows will appear once active subscriptions exist."
            className="py-8"
          />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] items-center gap-3 border-b border-hairline pb-1.5 text-[11px] font-medium text-secondary">
              <span>Subscription</span>
              <div className="relative h-4">
                <span className="absolute left-1/2 -translate-x-1/2 font-mono">50%</span>
              </div>
              <span className="text-right">Usage</span>
            </div>

            <div className="space-y-2.5">
              {expenses.license_utilization.map((item) => {
                const clampedPct = Math.max(0, Math.min(100, item.utilization_percent));
                return (
                  <div
                    key={item.subscription_id}
                    className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] items-center gap-3"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/subscriptions/${item.subscription_id}`}
                        className="block truncate text-table font-medium text-ink hover:text-accent"
                      >
                        {item.name}
                      </Link>
                      <span className="block truncate text-caption text-secondary">
                        {item.provider}
                      </span>
                    </div>

                    <div
                      className="relative h-2.5 w-full rounded-sm border border-hairline bg-canvas"
                      role="progressbar"
                      aria-label={`${item.name} license utilization`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(clampedPct)}
                    >
                      <div
                        style={{ width: `${clampedPct}%` }}
                        className={cn('h-full rounded-[2px]', item.low ? 'bg-warn' : 'bg-accent')}
                      />
                      <span
                        aria-hidden="true"
                        className="absolute -bottom-1 -top-1 left-1/2 w-px bg-ink/40"
                      />
                    </div>

                    <span
                      className={cn(
                        'whitespace-nowrap text-right font-mono text-caption tabular-nums',
                        item.low ? 'font-medium text-warn' : 'text-ink',
                      )}
                    >
                      {item.used} of {item.total} · {formatUtilizationPct(item.utilization_percent)}
                    </span>
                  </div>
                );
              })}
            </div>

            <table className="sr-only table-fixed w-px min-w-0">
              <caption>Subscription license utilization</caption>
              <thead>
                <tr>
                  <th>Subscription</th>
                  <th>Provider</th>
                  <th>Used</th>
                  <th>Total</th>
                  <th>Utilization</th>
                </tr>
              </thead>
              <tbody>
                {expenses.license_utilization.map((item) => (
                  <tr key={item.subscription_id}>
                    <td>{item.name}</td>
                    <td>{item.provider}</td>
                    <td>{item.used}</td>
                    <td>{item.total}</td>
                    <td>{formatUtilizationPct(item.utilization_percent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
