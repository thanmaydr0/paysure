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

const API_BASE = process.env.VITE_API_BASE_URL ?? 'http://localhost:8000';

test('subscriptions CRUD across all billing cycles, validation, renew cycles, utilization thresholds, totals, auto-renew, and screenshots', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const uniqueSuffix = Date.now().toString().slice(-5);
  const providerPrefix = `Suite-${uniqueSuffix}`;

  // 1. Login as seeded admin
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'demo-only-change-me';
  await page.getByLabel(/Work email/i).fill('admin@example.test');
  await page.getByLabel(/^Password/i).fill(demoPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('http://localhost:5173/');

  // Reuse the session token for API setup to keep the acceptance suite within the login rate limit.
  const token = await page.evaluate(() => window.sessionStorage.getItem('paysure.access_token'));
  if (!token) throw new Error('The authenticated session did not contain an access token.');

  // 2. Navigate to /subscriptions and capture list screenshots at 1440 and 390
  await page.getByRole('link', { name: 'Subscriptions' }).click();
  await expect(page).toHaveURL(/\/subscriptions$/);
  await expect(page.getByRole('heading', { name: 'Subscriptions' })).toBeVisible();
  await expect(page.getByRole('cell', { name: /Google Workspace/i }).first()).toBeVisible();
  await page.screenshot({ path: screenshotPath('subscriptions-list-1440.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(80);
  await page.screenshot({ path: screenshotPath('subscriptions-list-390.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  // 3. Navigate to /subscriptions/new, trigger validation errors, then create for each billing cycle
  await page.getByRole('button', { name: 'New subscription' }).click();
  await expect(page).toHaveURL(/\/subscriptions\/new$/);

  await page.getByLabel(/Subscription Name/i).fill(`Validation Probe ${uniqueSuffix}`);
  await page.getByLabel(/Service Provider/i).fill(providerPrefix);
  await page.getByLabel(/Cost \(INR\)/i).fill('0');
  await page.getByLabel(/Start Date/i).fill('2027-01-15');
  await page.getByLabel(/Next Renewal Date/i).fill('2027-01-01');
  const totalField = page.getByLabel(/Total Licenses/i);
  const usedField = page.getByLabel(/Used Licenses/i);
  await totalField.fill('10');
  await usedField.fill('12');
  await page.getByRole('button', { name: 'Create subscription' }).click();

  await expect(page.getByText('Subscription cost must be greater than zero')).toBeVisible();
  await expect(
    page.getByText('Next renewal date cannot be earlier than the subscription start date'),
  ).toBeVisible();
  await expect(page.getByText('Used licenses cannot exceed purchased licenses')).toBeVisible();

  await page.screenshot({ path: screenshotPath('subscriptions-create-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(60);
  await page.screenshot({ path: screenshotPath('subscriptions-create-390.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  // Create one subscription per billing cycle via UI with live cost/license check
  const cycleSpecs = [
    { cycle: 'Monthly', cost: '1000', used: '9', total: '20' }, // 45% -> Low
    { cycle: 'Quarterly', cost: '3000', used: '10', total: '20' }, // 50% -> NOT Low
    { cycle: 'Half-Yearly', cost: '6000', used: '12', total: '20' },
    { cycle: 'Yearly', cost: '12000', used: '15', total: '20' },
  ] as const;

  for (const spec of cycleSpecs) {
    await page.goto('/subscriptions/new');
    const subName = `${providerPrefix} ${spec.cycle}`;
    await page.getByLabel(/Subscription Name/i).fill(subName);
    await page.getByLabel(/Service Provider/i).fill(providerPrefix);
    await page.getByLabel(/Cost \(INR\)/i).fill(spec.cost);
    await page.getByLabel(/Billing Cycle/i).click();
    await page.getByRole('option', { name: spec.cycle, exact: true }).click();
    await page.getByLabel(/Start Date/i).fill('2026-01-15');
    await page.getByRole('button', { name: 'Suggest next renewal' }).click();
    await page.getByLabel(/Total Licenses/i).fill(spec.total);
    await page.getByLabel(/Used Licenses/i).fill(spec.used);
    await page.getByRole('button', { name: 'Create subscription' }).click();
    await expect(page.getByText(`Subscription ${subName} created.`, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/subscriptions\/\d+$/);
  }

  // 4. Verify utilization highlight <50% vs =50% and sticky totals sum on /subscriptions
  await page.goto(`/subscriptions?q=${encodeURIComponent(providerPrefix)}`);
  const lowRow = page.getByRole('row', { name: new RegExp(`${providerPrefix} Monthly`) });
  await expect(lowRow.getByText('Low', { exact: true })).toBeVisible();
  const halfRow = page.getByRole('row', { name: new RegExp(`${providerPrefix} Quarterly`) });
  await expect(halfRow.getByText('Low', { exact: true })).toHaveCount(0);

  // All 4 created subscriptions have monthly equivalent ₹1,000.00 each => ₹4,000.00 / month
  await expect(page.getByText(/Showing\s+4\s+active subscriptions/i)).toBeVisible();
  await expect(page.getByText('₹4,000.00').first()).toBeVisible();
  await expect(page.getByText('₹48,000.00').first()).toBeVisible();

  // 5. Seed subscriptions at 15 Jan 2027 via API for each billing cycle + one Cancelled, and test renew rules
  const expectedRenewals = [
    { cycle: 'Monthly', nextText: '15 Feb 2027' },
    { cycle: 'Quarterly', nextText: '15 Apr 2027' },
    { cycle: 'Half-Yearly', nextText: '15 Jul 2027' },
    { cycle: 'Yearly', nextText: '15 Jan 2028' },
  ] as const;

  let detailScreenshotId: number | null = null;
  for (const item of expectedRenewals) {
    const createRes = await request.post(`${API_BASE}/subscriptions`, {
      headers: { Authorization: `Bearer ${token}` },
      data: {
        subscription_name: `Renew-${uniqueSuffix}-${item.cycle}`,
        service_provider: providerPrefix,
        subscription_category: 'Developer Tools',
        subscription_cost: '2400.00',
        billing_cycle: item.cycle,
        subscription_start_date: '2026-01-15',
        next_renewal_date: '2027-01-15',
        total_licenses: 20,
        used_licenses: 8,
        subscription_status: 'Active',
        auto_renewal: false,
      },
    });
    expect(createRes.status()).toBe(201);
    const createdJson = (await createRes.json()) as { data: { id: number } };
    const subId = createdJson.data.id;
    if (item.cycle === 'Monthly') detailScreenshotId = subId;

    await page.goto(`/subscriptions/${subId}`);
    await expect(
      page.getByRole('heading', { name: `Renew-${uniqueSuffix}-${item.cycle}` }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Renew', exact: true }).click();
    const confirmDialog = page.getByRole('alertdialog');
    await expect(confirmDialog).toContainText(
      `Next renewal will move from 15 Jan 2027 to ${item.nextText}.`,
    );
    await confirmDialog.getByRole('button', { name: 'Confirm renewal' }).click();

    await expect(
      page.getByText(`Next renewal moved to ${item.nextText}.`, { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('cell', { name: item.nextText }).first()).toBeVisible();
  }

  // 6. Auto-renew toggle persists across reload + capture detail screenshots at 1440 and 390
  if (detailScreenshotId !== null) {
    await page.goto(`/subscriptions/${detailScreenshotId}`);
    const autoSwitch = page.getByRole('switch', { name: 'Toggle auto-renew' });
    await expect(autoSwitch).toHaveAttribute('aria-checked', 'false');
    await autoSwitch.click();
    await expect(page.getByText('Auto-renew enabled.', { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('switch', { name: 'Toggle auto-renew' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await page.screenshot({
      path: screenshotPath('subscriptions-detail-1440.png'),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(80);
    await page.screenshot({ path: screenshotPath('subscriptions-detail-390.png'), fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  // 7. Renewing a Cancelled subscription is blocked + banner displayed
  const cancelledRes = await request.post(`${API_BASE}/subscriptions`, {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      subscription_name: `Cancelled-${uniqueSuffix}`,
      service_provider: providerPrefix,
      subscription_category: 'Other',
      subscription_cost: '5000.00',
      billing_cycle: 'Monthly',
      subscription_start_date: '2026-01-15',
      next_renewal_date: '2027-01-15',
      total_licenses: 10,
      used_licenses: 5,
      subscription_status: 'Cancelled',
      auto_renewal: false,
    },
  });
  expect(cancelledRes.status()).toBe(201);
  const cancelledJson = (await cancelledRes.json()) as { data: { id: number } };
  await page.goto(`/subscriptions/${cancelledJson.data.id}`);
  await expect(page.getByText('Excluded from recurring expense totals.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Renew', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Record renewal', exact: true })).toBeDisabled();
});
