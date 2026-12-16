import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { subscriptionsApi } from '@/api';
import { AuthContext, type AuthContextValue } from '@/auth/auth-context';
import { TooltipProvider, ToastProvider } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { SubscriptionCreatePage } from '@/pages/SubscriptionCreatePage';
import { SubscriptionDetailPage } from '@/pages/SubscriptionDetailPage';
import type { SubscriptionDetail, UserRole } from '@/types/api';
import {
  addBillingCycle,
  computeMonthlyAndAnnualPreview,
  computeUtilizationPreview,
} from './subscription-calc';
import { subscriptionFormSchema } from './subscription-schema';

function makeAuthValue(role: UserRole = 'admin'): AuthContextValue {
  return {
    user: { id: 1, email: 'admin@example.test', full_name: 'Demo Admin', role },
    isLoading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(undefined),
  };
}

function renderWithRoutes(initialEntry: string, role: UserRole = 'admin') {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <ToastProvider>
          <AuthContext.Provider value={makeAuthValue(role)}>
            <MemoryRouter initialEntries={[initialEntry]}>
              <Routes>
                <Route path="/subscriptions" element={<div>Subscriptions List Route</div>} />
                <Route path="/subscriptions/new" element={<SubscriptionCreatePage />} />
                <Route path="/subscriptions/:id" element={<SubscriptionDetailPage />} />
              </Routes>
            </MemoryRouter>
          </AuthContext.Provider>
        </ToastProvider>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

describe('subscription billing math & schema validation', () => {
  it('advances billing cycles accurately including month-end clamping', () => {
    expect(addBillingCycle('2027-01-15', 'Monthly')).toBe('2027-02-15');
    expect(addBillingCycle('2027-01-15', 'Quarterly')).toBe('2027-04-15');
    expect(addBillingCycle('2027-01-15', 'Half-Yearly')).toBe('2027-07-15');
    expect(addBillingCycle('2027-01-15', 'Yearly')).toBe('2028-01-15');
    expect(addBillingCycle('2027-01-31', 'Monthly')).toBe('2027-02-28');
    expect(addBillingCycle('2024-02-29', 'Yearly')).toBe('2025-02-28');
  });

  it('computes monthly/annual previews with half-up rounding and utilization thresholds', () => {
    expect(computeMonthlyAndAnnualPreview('2000', 'Monthly')).toEqual({
      monthly: '2000.00',
      annual: '24000.00',
    });
    expect(computeMonthlyAndAnnualPreview('10000', 'Quarterly')).toEqual({
      monthly: '3333.33',
      annual: '40000.00',
    });

    expect(computeUtilizationPreview(20, 12)).toEqual({
      unused: 8,
      percent: 60,
      isLow: false,
    });
    expect(computeUtilizationPreview(20, 10)).toEqual({
      unused: 10,
      percent: 50,
      isLow: false,
    });
    expect(computeUtilizationPreview(20, 9)).toEqual({
      unused: 11,
      percent: 45,
      isLow: true,
    });
  });

  it('validates cost, license bounds, and renewal date against backend error copy', () => {
    const invalid = subscriptionFormSchema.safeParse({
      subscription_name: 'Design Suite',
      service_provider: 'Figma',
      subscription_category: 'Productivity Software',
      subscription_cost: '0',
      billing_cycle: 'Monthly',
      subscription_start_date: '2027-02-01',
      next_renewal_date: '2027-01-01',
      total_licenses: 10,
      used_licenses: 12,
      subscription_status: 'Active',
      auto_renewal: false,
      notes: '',
    });

    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      const messages = invalid.error.issues.map((i) => i.message);
      expect(messages).toContain('Subscription cost must be greater than zero');
      expect(messages).toContain(
        'Next renewal date cannot be earlier than the subscription start date',
      );
      expect(messages).toContain('Used licenses cannot exceed purchased licenses');
    }
  });
});

describe('SubscriptionCreatePage & SubscriptionDetailPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows live billing equivalents, utilization preview, and Suggest next renewal', async () => {
    const user = userEvent.setup();
    vi.spyOn(subscriptionsApi, 'meta').mockResolvedValue({
      data: {
        categories: ['Productivity Software', 'Developer Tools'],
        cycles: ['Monthly', 'Quarterly', 'Half-Yearly', 'Yearly'],
        statuses: ['Active', 'Expired', 'Cancelled'],
        providers: ['Figma'],
      },
    });

    renderWithRoutes('/subscriptions/new');

    await user.type(screen.getByLabelText(/Cost \(INR\)/i), '2000');
    expect(
      await screen.findByText(/Equivalent to ₹2,000\.00 per month · ₹24,000\.00 per year/i),
    ).toBeInTheDocument();

    const totalInput = screen.getByLabelText(/Total Licenses/i);
    const usedInput = screen.getByLabelText(/Used Licenses/i);
    await user.clear(totalInput);
    await user.type(totalInput, '20');
    await user.clear(usedInput);
    await user.type(usedInput, '12');

    expect(await screen.findByText(/8 unused/i)).toBeInTheDocument();
    expect(screen.getByText(/60% utilization/i)).toBeInTheDocument();

    const startInput = screen.getByLabelText(/Start Date/i);
    await user.clear(startInput);
    await user.type(startInput, '2027-01-15');
    await user.click(screen.getByRole('button', { name: 'Suggest next renewal' }));
    expect(screen.getByLabelText(/Next Renewal Date/i)).toHaveValue('2027-02-15');
  });

  it('renders Excluded banner and blocks Renew for Cancelled subscriptions, plus 404 state', async () => {
    const cancelledDetail: SubscriptionDetail = {
      id: 9,
      subscription_name: 'Legacy Planning',
      service_provider: 'Example Co',
      subscription_category: 'Productivity Software',
      subscription_cost: '8000.00',
      monthly_equivalent_cost: '8000.00',
      annual_equivalent_cost: '96000.00',
      excluded_from_totals: true,
      billing_cycle: 'Monthly',
      subscription_start_date: '2025-01-01',
      next_renewal_date: '2027-01-15',
      total_licenses: 10,
      used_licenses: 5,
      unused_licenses: 5,
      license_utilization_percent: 50,
      low_utilization: false,
      estimated_unused_license_monthly_cost: '0.00',
      days_until_renewal: 31,
      renewal_state: 'Not applicable',
      subscription_status: 'Cancelled',
      auto_renewal: false,
      notes: '',
      created_at: '2025-01-01T00:00:00+05:30',
      updated_at: '2025-01-01T00:00:00+05:30',
      renewal_history: [],
    };

    vi.spyOn(subscriptionsApi, 'meta').mockResolvedValue({
      data: {
        categories: ['Productivity Software'],
        cycles: ['Monthly', 'Quarterly', 'Half-Yearly', 'Yearly'],
        statuses: ['Active', 'Expired', 'Cancelled'],
        providers: [],
      },
    });
    vi.spyOn(subscriptionsApi, 'get').mockResolvedValueOnce({ data: cancelledDetail });

    renderWithRoutes('/subscriptions/9');

    expect(await screen.findByText('Excluded from recurring expense totals.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Renew' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Record renewal' })).toBeDisabled();

    vi.spyOn(subscriptionsApi, 'get').mockRejectedValueOnce(
      new ApiError({
        status: 404,
        code: 'subscription_not_found',
        message: 'Subscription 9999 was not found',
        details: [],
      }),
    );

    renderWithRoutes('/subscriptions/9999');
    expect(await screen.findByText('This subscription could not be found.')).toBeInTheDocument();
  });
});
