import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { subscriptionsApi } from '@/api';
import { AuthContext, type AuthContextValue } from '@/auth/auth-context';
import { ToastProvider, TooltipProvider } from '@/components/ui';
import type {
  AuthUser,
  DashboardExpenses,
  DashboardSummary,
  UpcomingRenewalsResponse,
} from '@/types/api';
import { DashboardCharts } from './DashboardCharts';
import { MetricStrip } from './MetricStrip';
import { UpcomingRenewalsPanel } from './UpcomingRenewalsPanel';

const MOCK_SUMMARY: DashboardSummary = {
  total_assets: 14,
  assigned_assets: 6,
  available_assets: 5,
  assets_under_maintenance: 2,
  retired_assets: 1,
  total_asset_purchase_value: '12570.00',
  purchase_value_excluding_retired: '12270.00',
  active_subscriptions: 8,
  monthly_subscription_expense: '54000.00',
  annual_subscription_expense: '648000.00',
  subscriptions_renewing_within_30_days: 4,
  overdue_subscription_renewals: 1,
  assets_warranty_expiring_within_30_days: 3,
  total_unused_licenses: 63,
  monthly_unused_license_cost: '22066.67',
  low_utilization_subscriptions: 4,
  generated_at: '2026-12-14T16:05:00+05:30',
  as_of_date: '2026-12-14',
  budget_month_amount: '100000.00',
  budget_remaining: '46000.00',
  budget_used_percent: 54.0,
};

const ZERO_SUMMARY: DashboardSummary = {
  ...MOCK_SUMMARY,
  total_assets: 0,
  assigned_assets: 0,
  available_assets: 0,
  assets_under_maintenance: 0,
  retired_assets: 0,
  total_asset_purchase_value: '0.00',
  purchase_value_excluding_retired: '0.00',
  active_subscriptions: 0,
  monthly_subscription_expense: '0.00',
  annual_subscription_expense: '0.00',
  subscriptions_renewing_within_30_days: 0,
  overdue_subscription_renewals: 0,
  assets_warranty_expiring_within_30_days: 0,
  total_unused_licenses: 0,
  monthly_unused_license_cost: '0.00',
  low_utilization_subscriptions: 0,
};

const MOCK_RENEWALS: UpcomingRenewalsResponse = {
  overdue: [
    {
      id: 5,
      name: 'Customer CRM',
      provider: 'Example CRM',
      cost: '60000.00',
      billing_cycle: 'Half-Yearly',
      monthly_equivalent: '10000.00',
      next_renewal_date: '2026-12-12',
      days_until: -3,
      auto_renewal: true,
    },
  ],
  upcoming: [
    {
      id: 2,
      name: 'GitHub',
      provider: 'GitHub',
      cost: '24000.00',
      billing_cycle: 'Yearly',
      monthly_equivalent: '2000.00',
      next_renewal_date: '2026-12-24',
      days_until: 9,
      auto_renewal: true,
    },
  ],
  window_end: '2027-01-14',
};

const MOCK_EXPENSES: DashboardExpenses = {
  by_category: [
    {
      category: 'Cloud Infrastructure',
      monthly_cost: '10000.00',
      annual_cost: '120000.00',
      subscription_count: 1,
    },
  ],
  by_provider: [
    {
      provider: 'Google',
      monthly_cost: '10000.00',
      annual_cost: '120000.00',
      subscription_count: 1,
    },
  ],
  license_utilization: [
    {
      subscription_id: 1,
      name: 'Google Workspace',
      provider: 'Google',
      total: 20,
      used: 18,
      unused: 2,
      utilization_percent: 90,
      low: false,
    },
    {
      subscription_id: 5,
      name: 'Customer CRM',
      provider: 'Example CRM',
      total: 20,
      used: 6,
      unused: 14,
      utilization_percent: 30,
      low: true,
    },
  ],
  assets_by_category: [{ label: 'Laptop', count: 4, purchase_value: '5350.00' }],
  assets_by_status: [
    { label: 'Assigned', count: 6, purchase_value: '6370.00' },
    { label: 'Available', count: 5, purchase_value: '3900.00' },
  ],
  monthly_vs_budget: [],
};

function renderWithProviders(ui: React.ReactNode, role: AuthUser['role'] = 'manager') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const authValue: AuthContextValue = {
    user: { id: 1, email: 'user@example.test', full_name: 'Test User', role },
    isLoading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    refreshUser: vi.fn(),
  };

  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={authValue}>
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter>{ui}</MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe('MetricStrip', () => {
  it('renders all 12 metrics in three bands with pre-filtered links and warn styling when > 0', () => {
    renderWithProviders(
      <MetricStrip summary={MOCK_SUMMARY} loading={false} error={null} onRetry={vi.fn()} />,
    );

    const expectedLabels = [
      'Total IT Assets',
      'Assigned',
      'Available',
      'Under Maintenance',
      'Total Purchase Value',
      'Active',
      'Monthly Expenses',
      'Annual Expenses',
      'Renewing within 30 days',
      'Warranty expiring within 30 days',
      'Total Unused Licenses',
      'Monthly Unused License Cost',
    ];
    for (const label of expectedLabels) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    expect(screen.getByText('₹54,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹6,48,000.00')).toBeInTheDocument();
    expect(screen.getByText('₹22,066.67').parentElement).toHaveClass('text-warn');
    expect(screen.getByText('63')).toHaveClass('text-warn');
    expect(screen.getByText('Estimated; not actual savings')).toBeInTheDocument();
    expect(screen.getByText('of 14 total')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Available/i })).toHaveAttribute(
      'href',
      '/assets?status=Available',
    );
    expect(screen.getByRole('link', { name: /Renewing within 30 days/i })).toHaveAttribute(
      'href',
      '/subscriptions?status=Active&renewing_within_days=30',
    );
    expect(screen.getByRole('link', { name: /Warranty expiring within 30 days/i })).toHaveAttribute(
      'href',
      '/assets?warranty_expiring_within_30_days=30'.replace('within_30', 'within') ||
        '/assets?warranty_expiring_within_days=30',
    );
  });

  it('does not apply warn color on zero-value Attention metrics and supports error retry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    const { rerender } = renderWithProviders(
      <MetricStrip summary={ZERO_SUMMARY} loading={false} error={null} onRetry={onRetry} />,
    );

    const unusedCostLink = screen.getByRole('link', { name: /Monthly Unused License Cost/i });
    expect(unusedCostLink.querySelector('.text-warn')).toBeNull();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter>
              <MetricStrip
                summary={undefined}
                loading={false}
                error="Database connection timed out."
                onRetry={onRetry}
              />
            </MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Database connection timed out.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('UpcomingRenewalsPanel', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders overdue and upcoming rows and executes inline renew for manager/admin', async () => {
    const user = userEvent.setup();
    const renewSpy = vi.spyOn(subscriptionsApi, 'renew').mockResolvedValueOnce({
      data: {
        subscription: {
          id: 2,
          subscription_name: 'GitHub',
          service_provider: 'GitHub',
          subscription_category: 'Developer Tools',
          subscription_cost: '24000.00',
          monthly_equivalent_cost: '2000.00',
          annual_equivalent_cost: '24000.00',
          excluded_from_totals: false,
          billing_cycle: 'Yearly',
          subscription_start_date: '2025-01-01',
          next_renewal_date: '2027-12-24',
          total_licenses: 12,
          used_licenses: 6,
          unused_licenses: 6,
          license_utilization_percent: 50,
          low_utilization: false,
          estimated_unused_license_monthly_cost: '1000.00',
          days_until_renewal: 374,
          renewal_state: 'Upcoming',
          subscription_status: 'Active',
          auto_renewal: true,
          notes: '',
          created_at: '2025-01-01T00:00:00+05:30',
          updated_at: '2026-12-15T00:00:00+05:30',
        },
        history: {
          id: 1,
          previous_renewal_date: '2026-12-24',
          next_renewal_date: '2027-12-24',
          billing_cycle: 'Yearly',
          cost_at_renewal: '24000.00',
          performed_by_user_id: 1,
          renewed_at: '2026-12-15T00:00:00+05:30',
        },
      },
    });

    renderWithProviders(
      <UpcomingRenewalsPanel data={MOCK_RENEWALS} loading={false} error={null} onRetry={vi.fn()} />,
      'manager',
    );

    expect(screen.getAllByText('Overdue (1)').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Customer CRM').length).toBeGreaterThan(0);
    expect(screen.getAllByText('in 9 days').length).toBeGreaterThan(0);

    const renewButtons = screen.getAllByRole('button', { name: 'Renew' });
    expect(renewButtons.length).toBeGreaterThanOrEqual(2);
    await user.click(renewButtons[renewButtons.length - 1]!);

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm renewal' }));

    await waitFor(() => {
      expect(renewSpy).toHaveBeenCalledWith(2, expect.any(String));
    });
  });

  it('hides Renew actions for viewers and handles empty and error states', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    renderWithProviders(
      <UpcomingRenewalsPanel
        data={{ overdue: [], upcoming: [], window_end: '2027-01-14' }}
        nextScheduled={{ name: 'Endpoint Security', next_renewal_date: '2027-02-28' }}
        loading={false}
        error={null}
        onRetry={onRetry}
      />,
      'viewer',
    );

    expect(screen.queryByRole('button', { name: 'Renew' })).not.toBeInTheDocument();
    expect(screen.getByText('No renewals in the next 30 days.')).toBeInTheDocument();
    expect(screen.getByText(/28 Feb 2027 \(Endpoint Security\)/)).toBeInTheDocument();

    renderWithProviders(
      <UpcomingRenewalsPanel
        data={undefined}
        loading={false}
        error="Could not fetch renewals."
        onRetry={onRetry}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('DashboardCharts', () => {
  it('renders all 5 chart panels with utilization bars and screen-reader tables', () => {
    renderWithProviders(
      <DashboardCharts expenses={MOCK_EXPENSES} loading={false} error={null} onRetry={vi.fn()} />,
    );

    expect(screen.getByText('Subscription Expense by Category')).toBeInTheDocument();
    expect(screen.getByText('Monthly Spend by Provider')).toBeInTheDocument();
    expect(screen.getByText('Assets by Status')).toBeInTheDocument();
    expect(screen.getByText('Assets by Category')).toBeInTheDocument();
    expect(screen.getByText('License Utilization')).toBeInTheDocument();

    expect(screen.getByText('18 of 20 · 90%')).toBeInTheDocument();
    expect(screen.getByText('6 of 20 · 30%')).toHaveClass('text-warn');
  });
});
