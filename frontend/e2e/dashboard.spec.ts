import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.SCREENSHOT_DIR ??
  path.resolve(import.meta.dirname, '..', 'test-results', 'screenshots');

function screenshotPath(filename: string): string {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  return path.join(SCREENSHOT_DIR, filename);
}

function formatExpectedINR(raw: string): string {
  const num = Number(raw);
  const [intPart = '0', fracPart = '00'] = num.toFixed(2).split('.');
  const formattedInt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(
    BigInt(intPart),
  );
  return `₹${formattedInt}.${fracPart}`;
}

test('loads real seeded dashboard, asserts 12 metrics and API expense totals, and captures viewports', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');

  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'demo-only-change-me';
  await page.getByLabel(/Work email/i).fill('admin@example.test');
  await page.getByLabel(/^Password/i).fill(demoPassword);

  const summaryResponsePromise = page.waitForResponse(
    (res) => res.url().endsWith('/dashboard/summary') && res.request().method() === 'GET',
  );
  const expensesResponsePromise = page.waitForResponse(
    (res) => res.url().endsWith('/dashboard/expenses') && res.request().method() === 'GET',
  );

  await page.getByRole('button', { name: 'Sign in' }).click();

  const [summaryRes, expensesRes] = await Promise.all([
    summaryResponsePromise,
    expensesResponsePromise,
  ]);
  expect(summaryRes.status()).toBe(200);
  expect(expensesRes.status()).toBe(200);

  const summaryJson = (await summaryRes.json()) as {
    data: {
      monthly_subscription_expense: string;
      annual_subscription_expense: string;
    };
  };

  await expect(page).toHaveURL('http://localhost:5173/');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByText(/^Updated .* IST$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Budget vs Expense' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Recommendations' })).toBeVisible();
  await expect(page.getByText(/current monthly-equivalent cost is ₹3,000\.00/)).toBeVisible();

  const requiredLabels = [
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

  for (const label of requiredLabels) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }

  const expectedMonthly = formatExpectedINR(summaryJson.data.monthly_subscription_expense);
  const expectedAnnual = formatExpectedINR(summaryJson.data.annual_subscription_expense);

  await expect(page.getByRole('link', { name: /Monthly Expenses/i })).toContainText(
    expectedMonthly,
  );
  await expect(page.getByRole('link', { name: /Annual Expenses/i })).toContainText(expectedAnnual);

  await expect(
    page.getByRole('heading', { name: 'Subscription Expense by Category' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Monthly Spend by Provider' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Assets by Status' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Assets by Category' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'License Utilization' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Upcoming Renewals' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Warranty Expiring' })).toBeVisible();

  // Capture screenshots at 1440, 1024, 768, and 390
  await page.screenshot({ path: screenshotPath('dashboard-1440.png'), fullPage: true });

  await page.setViewportSize({ width: 1024, height: 900 });
  await page.waitForTimeout(80);
  await page.screenshot({ path: screenshotPath('dashboard-1024.png'), fullPage: true });

  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(80);
  await page.screenshot({ path: screenshotPath('dashboard-768.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);
  await page.screenshot({ path: screenshotPath('dashboard-390.png'), fullPage: true });

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
