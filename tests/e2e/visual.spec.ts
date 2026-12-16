import { expect, test } from '@playwright/test';

const employee = { id: 1, employee_id: 'PA-1001', employee_name: 'Aarav Menon', email: 'aarav.menon@example.com', department: 'Engineering', employment_status: 'Active', assigned_asset_count: 1 };
const asset = { id: 1, asset_code: 'AST-001', asset_name: 'Engineering laptop', asset_category: 'Laptop', brand: 'Lenovo', model: 'ThinkPad T14', serial_number: 'T14-A1', purchase_date: '2025-01-04', purchase_price: '1600.00', warranty_expiry_date: '2027-01-03', asset_status: 'Assigned', assigned_employee_id: 1, assigned_employee: employee, notes: 'Illustrative fictional sample asset' };
const subscription = { id: 1, subscription_name: 'Workspace', service_provider: 'Google', subscription_category: 'Productivity Software', subscription_cost: '10000.00', monthly_equivalent_cost: '10000.00', annual_equivalent_cost: '120000.00', excluded_from_totals: false, estimated_unused_license_monthly_cost: '1000.00', billing_cycle: 'Monthly', subscription_start_date: '2025-12-14', next_renewal_date: '2026-12-19', days_until_renewal: 5, renewal_state: 'Due soon', total_licenses: 20, used_licenses: 18, unused_licenses: 2, license_utilization_percent: 90.0, low_utilization: false, subscription_status: 'Active', auto_renewal: true, notes: 'Illustrative fictional subscription', renewal_history: [] };
const envelope = (data: unknown, total = 1) => ({ data, meta: { page: 1, page_size: 10, total, total_pages: 1 } });

test('renders the dashboard and mandatory inventory screens', async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api', '');
    const method = route.request().method();
    let body: unknown = { data: {} };
    if (path === '/auth/login' && method === 'POST') body = envelope({ access_token: 'visual-demo-token', token_type: 'bearer', role: 'admin', email: 'admin@example.com' });
    else if (path === '/auth/me') body = envelope({ id: 1, email: 'admin@example.com', role: 'admin' });
    else if (path === '/dashboard/summary') body = envelope({ total_assets: 10, assigned_assets: 4, available_assets: 4, assets_under_maintenance: 1, retired_assets: 1, total_asset_purchase_value: '8260.00', purchase_value_excluding_retired: '7000.00', active_subscriptions: 6, monthly_subscription_expense: '31833.33', annual_subscription_expense: '382000.00', subscriptions_renewing_within_30_days: 3, overdue_subscription_renewals: 0, assets_warranty_expiring_within_30_days: 1, total_unused_licenses: 31, monthly_unused_license_cost: '9850.00', low_utilization_subscriptions: 1, generated_at: '2026-12-14T10:00:00+05:30', as_of_date: '2026-12-14', budget_month_amount: '100000.00', budget_remaining: '68166.67', budget_used_percent: 31.83 });
    else if (path === '/dashboard/expenses') body = envelope({ by_category: [{ category: 'Productivity Software', monthly_cost: '10000.00', annual_cost: '120000.00', subscription_count: 1 }, { category: 'Cloud Infrastructure', monthly_cost: '10000.00', annual_cost: '120000.00', subscription_count: 1 }, { category: 'Developer Tools', monthly_cost: '2000.00', annual_cost: '24000.00', subscription_count: 1 }, { category: 'Artificial Intelligence', monthly_cost: '12000.00', annual_cost: '120000.00', subscription_count: 1 }], by_provider: [{ provider: 'Google', monthly_cost: '10000.00', annual_cost: '120000.00', subscription_count: 1 }], assets_by_category: [{ label: 'Laptop', count: 5, purchase_value: '5000.00' }], assets_by_status: [{ label: 'Assigned', count: 4, purchase_value: '3000.00' }, { label: 'Available', count: 4, purchase_value: '3000.00' }, { label: 'Under Maintenance', count: 1, purchase_value: '1000.00' }, { label: 'Retired', count: 1, purchase_value: '1260.00' }], license_utilization: [{ subscription_id: 1, name: 'Workspace', provider: 'Google', used: 18, total: 20, unused: 2, utilization_percent: 90, low: false }], monthly_vs_budget: [] });
    else if (path === '/dashboard/upcoming-renewals') body = envelope({ overdue: [], upcoming: [{ id: 1, name: 'Workspace', provider: 'Google', cost: '10000.00', billing_cycle: 'Monthly', monthly_equivalent: '10000.00', next_renewal_date: '2026-12-19', days_until: 5, auto_renewal: true }], window_end: '2027-01-13' });
    else if (path === '/dashboard/warranty-expiries') body = envelope({ overdue: [], upcoming: [], window_end: '2027-01-13' });
    else if (path === '/dashboard/recommendations') body = envelope([{ type: 'low_utilization', subscription_id: 5, subscription_name: 'Design suite', message: '8 of 20 licenses are unused; review the license count.', estimated_monthly_unused_cost: '4000.00' }]);
    else if (path.startsWith('/employees')) body = envelope([employee]);
    else if (path === '/assets/1/history') body = envelope([{ id: 1, action: 'assigned', note: '', occurred_at: '2026-01-02T10:00:00Z' }]);
    else if (path === '/assets/1') body = envelope(asset);
    else if (path.startsWith('/assets')) body = envelope([asset]);
    else if (path === '/subscriptions/1/history') body = envelope([]);
    else if (path === '/subscriptions/1') body = envelope(subscription);
    else if (path.startsWith('/subscriptions')) body = envelope([subscription]);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.goto('/');
  await page.getByLabel('Password').fill('visual-demo');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Technology overview' })).toBeVisible();
  await page.screenshot({ path: '../screenshots/technology-dashboard.png', fullPage: true });

  await page.getByRole('link', { name: 'IT assets' }).click();
  await expect(page.getByRole('heading', { name: 'IT assets' })).toBeVisible();
  await expect(page.getByText('Engineering laptop')).toBeVisible();
  await page.screenshot({ path: '../screenshots/it-asset-list.png', fullPage: true });

  await page.getByRole('link', { name: 'Engineering laptop' }).click();
  await expect(page.getByRole('heading', { name: 'Engineering laptop' })).toBeVisible();
  await expect(page.getByLabel('Status')).toHaveValue('Assigned');
  await page.screenshot({ path: '../screenshots/it-asset-detail.png', fullPage: true });

  await page.getByRole('link', { name: 'Subscriptions' }).click();
  await expect(page.getByRole('heading', { name: 'Subscriptions' })).toBeVisible();
  await expect(page.getByText('Workspace').first()).toBeVisible();
  await page.screenshot({ path: '../screenshots/subscription-list.png', fullPage: true });

  await page.getByRole('link', { name: 'Workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Workspace' })).toBeVisible();
  await page.screenshot({ path: '../screenshots/subscription-detail.png', fullPage: true });
});
