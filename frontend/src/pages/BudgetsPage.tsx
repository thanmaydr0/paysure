import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, X } from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { budgetsApi } from '@/api';
import { useCan } from '@/auth/auth-context';
import {
  Button,
  CurrencyInput,
  FormField,
  Input,
  PageHeader,
  Panel,
  useToast,
} from '@/components/ui';
import { CHART_AXIS_TICK, CHART_GRID_PROPS, CHART_PALETTE } from '@/components/ui/chart-theme';
import { formatINR, formatMoneyFromMinorUnits, moneyToMinorUnits } from '@/lib/format';
import type { BudgetComparisonItem } from '@/types/api';

function monthKey(month: string): string {
  return month.slice(0, 7);
}

function monthLabel(month: string): string {
  return new Date(`${monthKey(month)}-01T00:00:00`).toLocaleDateString('en-IN', {
    month: 'short',
    year: '2-digit',
  });
}

function validAmount(value: string): boolean {
  return /^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(value);
}

function normalizeAmount(value: string): string {
  const [integerPart = '0', fractionPart = ''] = value.split('.');
  return `${integerPart}.${fractionPart.padEnd(2, '0')}`;
}

export function BudgetsPage() {
  const isAdmin = useCan('admin');
  const queryClient = useQueryClient();
  const toast = useToast();
  const comparisonQuery = useQuery({
    queryKey: ['budgets', 'comparison', 12],
    queryFn: ({ signal }) => budgetsApi.comparison(12, signal),
  });
  const defaultQuery = useQuery({
    queryKey: ['budgets', 'default'],
    queryFn: ({ signal }) => budgetsApi.default(signal),
  });
  const months = comparisonQuery.data?.data.months ?? [];
  const current: BudgetComparisonItem | undefined = months.at(-1);
  const [editingMonth, setEditingMonth] = useState<string | null>(null);
  const [monthAmount, setMonthAmount] = useState('');
  const [monthError, setMonthError] = useState('');
  const [defaultAmount, setDefaultAmount] = useState<string | null>(null);
  const [defaultError, setDefaultError] = useState('');

  const monthMutation = useMutation({
    mutationFn: ({ month, amount }: { month: string; amount: string }) =>
      budgetsApi.updateMonth(month, amount),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['budgets'] });
      setEditingMonth(null);
      setMonthError('');
      toast.success('Monthly budget saved.');
    },
    onError: (error: Error) => setMonthError(error.message),
  });
  const defaultMutation = useMutation({
    mutationFn: (amount: string) => budgetsApi.updateDefault(amount),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['budgets'] });
      setDefaultAmount(null);
      setDefaultError('');
      toast.success('Default monthly budget saved.');
    },
    onError: (error: Error) => setDefaultError(error.message),
  });

  const defaultRecord = defaultQuery.data?.data;
  const draftDefault = defaultAmount ?? defaultRecord?.amount ?? '';
  const budget = current ? moneyToMinorUnits(current.budget) : 0n;
  const expense = current ? moneyToMinorUnits(current.committed_monthly_equivalent) : 0n;
  const usedPercent =
    budget > 0n ? Math.max(0, Math.min(100, Number((expense * 10000n) / budget) / 100)) : 0;
  const variance = expense - budget;
  const varianceCopy =
    variance === 0n
      ? 'On budget'
      : `${formatINR(formatMoneyFromMinorUnits(variance < 0n ? -variance : variance))} ${variance < 0n ? 'under' : 'over'} budget`;
  const chartData = months.map((item) => ({
    month: monthLabel(item.month),
    budget: Number(item.budget),
    expense: Number(item.committed_monthly_equivalent),
  }));

  function beginEdit(item: BudgetComparisonItem) {
    setEditingMonth(item.month);
    setMonthAmount(item.budget);
    setMonthError('');
  }

  function saveMonth(month: string) {
    if (!validAmount(monthAmount)) {
      setMonthError('Enter a non-negative amount with up to 2 decimal places.');
      return;
    }
    monthMutation.mutate({ month: monthKey(month), amount: normalizeAmount(monthAmount) });
  }

  function saveDefault() {
    if (!validAmount(draftDefault)) {
      setDefaultError('Enter a non-negative amount with up to 2 decimal places.');
      return;
    }
    defaultMutation.mutate(normalizeAmount(draftDefault));
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Budgets"
        description="Monthly technology run-rate against the configured spend limit."
      />

      <Panel
        title="Current month"
        description={current ? monthLabel(current.month) : 'Loading the latest month'}
      >
        {current ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="space-y-1">
                <p className="font-mono text-title font-semibold tabular-nums text-ink">
                  {formatINR(current.committed_monthly_equivalent)}
                </p>
                <p className="text-caption text-secondary">
                  Run-rate against {formatINR(current.budget)} budget
                </p>
              </div>
              <p className={`font-medium ${variance <= 0 ? 'text-ok' : 'text-danger'}`}>
                {varianceCopy}
              </p>
            </div>
            <div
              className="relative h-3 border border-hairline bg-subtle"
              aria-label={`${usedPercent.toFixed(0)} percent of budget used`}
              role="img"
            >
              <div
                className={`h-full ${usedPercent > 100 ? 'bg-danger' : usedPercent >= 90 ? 'bg-warn' : 'bg-accent'}`}
                style={{ width: `${usedPercent}%` }}
              />
              <span
                aria-hidden="true"
                className="absolute -top-1.5 h-6 border-l border-warn"
                style={{ left: '90%' }}
              />
              <span
                aria-hidden="true"
                className="absolute -top-1.5 h-6 border-l-2 border-ink"
                style={{ left: 'calc(100% - 1px)' }}
              />
            </div>
            <div className="flex justify-between font-mono text-caption text-secondary">
              <span>0%</span>
              <span>90%</span>
              <span>100%</span>
            </div>
          </div>
        ) : (
          <p role="status" className="text-table text-secondary">
            Loading budget run-rate…
          </p>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <Panel
            title="12-month comparison"
            description="Monthly budget against committed subscription run-rate."
          >
            <div
              className="h-[280px] w-full"
              role="img"
              aria-label="Chart comparing monthly budget and committed subscription expense"
            >
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 12, right: 8, bottom: 0, left: 4 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis dataKey="month" tick={CHART_AXIS_TICK} axisLine={false} tickLine={false} />
                  <YAxis
                    tick={CHART_AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`}
                    width={48}
                  />
                  <Tooltip formatter={(value) => formatINR(String(value))} />
                  <Bar
                    dataKey="expense"
                    name="Expense run-rate"
                    fill={CHART_PALETTE[0]}
                    maxBarSize={26}
                    isAnimationActive={false}
                  />
                  <Line
                    dataKey="budget"
                    name="Budget"
                    type="monotone"
                    stroke={CHART_PALETTE[1]}
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 flex gap-5 border-t border-hairline pt-3 text-caption text-secondary">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-accent" />
                Expense
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-0.5 w-4 bg-info" />
                Budget
              </span>
            </div>
          </Panel>
        </div>
        <div className="xl:col-span-4">
          <Panel
            title="Default monthly budget"
            description={`Fallback for months without an override · ${defaultRecord?.source ?? 'loading'}`}
          >
            <div className="space-y-3">
              <FormField label="Default amount" error={defaultError}>
                <CurrencyInput
                  aria-label="Default monthly budget"
                  value={draftDefault}
                  onValueChange={setDefaultAmount}
                  disabled={!isAdmin || defaultMutation.isPending}
                />
              </FormField>
              {isAdmin && (
                <Button loading={defaultMutation.isPending} onClick={saveDefault}>
                  Save default
                </Button>
              )}
              {!isAdmin && (
                <p className="text-caption text-secondary">
                  Read-only. Administrators can change the default.
                </p>
              )}
            </div>
          </Panel>
        </div>
      </div>

      <Panel
        title="Monthly budgets"
        description="Overrides apply to the selected month. Unedited months use the default amount."
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-table">
            <thead className="border-b border-hairline bg-subtle text-caption text-secondary">
              <tr>
                <th className="px-4 py-2.5 font-medium">Month</th>
                <th className="px-4 py-2.5 text-right font-medium">Budget</th>
                <th className="px-4 py-2.5 text-right font-medium">Run-rate</th>
                <th className="px-4 py-2.5 text-right font-medium">Variance</th>
                <th className="px-4 py-2.5 text-right font-medium">Source</th>
                {isAdmin && <th className="w-20 px-4 py-2.5" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {months.map((item) => {
                const diff =
                  moneyToMinorUnits(item.budget) -
                  moneyToMinorUnits(item.committed_monthly_equivalent);
                const isEditing = editingMonth === item.month;
                return (
                  <tr key={item.month}>
                    <td className="px-4 py-2.5 font-medium text-ink">{monthLabel(item.month)}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {isEditing ? (
                        <div className="ml-auto w-40">
                          <Input
                            aria-label={`Budget for ${monthLabel(item.month)}`}
                            inputMode="decimal"
                            value={monthAmount}
                            onChange={(event) => setMonthAmount(event.target.value)}
                            aria-invalid={Boolean(monthError)}
                          />
                        </div>
                      ) : (
                        formatINR(item.budget)
                      )}
                      {isEditing && monthError && (
                        <p role="alert" className="mt-1 text-caption text-danger">
                          {monthError}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatINR(item.committed_monthly_equivalent)}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums ${diff >= 0n ? 'text-ok' : 'text-danger'}`}
                    >
                      {formatINR(formatMoneyFromMinorUnits(diff >= 0n ? diff : -diff))}{' '}
                      {diff >= 0n ? 'under' : 'over'}
                    </td>
                    <td className="px-4 py-2.5 text-right text-secondary">{item.source}</td>
                    {isAdmin && (
                      <td className="px-4 py-2.5 text-right">
                        {isEditing ? (
                          <div className="inline-flex gap-1">
                            <Button
                              size="sm"
                              aria-label={`Save ${monthLabel(item.month)} budget`}
                              loading={monthMutation.isPending}
                              onClick={() => saveMonth(item.month)}
                            >
                              <Check size={13} />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label="Cancel budget edit"
                              onClick={() => setEditingMonth(null)}
                            >
                              <X size={13} />
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Edit ${monthLabel(item.month)} budget`}
                            onClick={() => beginEdit(item)}
                          >
                            <Pencil size={13} />
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
