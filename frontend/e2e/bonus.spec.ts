import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const API_BASE = process.env.VITE_API_BASE_URL ?? 'http://localhost:8000';
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'demo-only-change-me';
let apiContext: APIRequestContext | null = null;
let adminToken = '';
let viewerToken = '';

test.beforeAll(async ({ playwright }) => {
  apiContext = await playwright.request.newContext();
  const fetchToken = async (email: string): Promise<string> => {
    const response = await apiContext!.post(`${API_BASE}/auth/login`, {
      data: { email, password: DEMO_PASSWORD },
    });
    if (!response.ok()) throw new Error(`Could not authenticate ${email} for browser acceptance.`);
    const payload = (await response.json()) as { data: { access_token: string } };
    return payload.data.access_token;
  };
  adminToken = await fetchToken('admin@example.test');
  viewerToken = await fetchToken('viewer@example.test');
});

test.afterAll(async () => {
  await apiContext?.dispose();
});

async function capture(page: Page, filename: string): Promise<void> {
  const screenshotPath = path.resolve('test-results/screenshots', filename);
  await mkdir(path.dirname(screenshotPath), { recursive: true });
  await page.screenshot({ path: screenshotPath, fullPage: true });
}

async function downloadCsv(page: Page): Promise<{ filename: string; contents: string }> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export CSV' }).click(),
  ]);
  const filePath = await download.path();
  if (!filePath) throw new Error('Playwright did not provide a downloaded CSV path.');
  return {
    filename: download.suggestedFilename(),
    contents: (await readFile(filePath, 'utf8')).replace(/^\uFEFF/, ''),
  };
}

async function signIn(page: Page, email = 'admin@example.test'): Promise<void> {
  await page.goto('/login');
  const token = email === 'viewer@example.test' ? viewerToken : adminToken;
  await page.evaluate(
    (value) => window.sessionStorage.setItem('paysure.access_token', value),
    token,
  );
  await page.goto('/');
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole('button', { name: /Search.*Ctrl K/ })).toBeVisible();
}

test('CSV export uses filtered rows and preserves the server filename and header', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/employees?q=Aarav');
  await expect(page.getByRole('cell', { name: 'Aarav Menon' }).first()).toBeVisible();
  const employees = await downloadCsv(page);
  expect(employees.filename).toMatch(/^employees_\d{4}-\d{2}-\d{2}\.csv$/);
  expect(employees.contents.split(/\r?\n/, 1)[0]).toBe('Employee ID,Name,Email,Department,Status');
  expect(employees.contents).toContain('Aarav Menon');
  expect(employees.contents).not.toContain('Diya Shah');

  await page.goto('/assets?category=Laptop');
  const assets = await downloadCsv(page);
  expect(assets.filename).toMatch(/^assets_\d{4}-\d{2}-\d{2}\.csv$/);
  expect(assets.contents.split(/\r?\n/, 1)[0]).toBe(
    'Asset ID,Name,Category,Brand,Model,Serial Number,Purchase Date,Purchase Price,Warranty Expiry,Status,Assigned Employee',
  );
  expect(assets.contents).toContain(',Laptop,');

  await page.goto('/subscriptions?q=Google+Workspace');
  const subscriptions = await downloadCsv(page);
  expect(subscriptions.filename).toMatch(/^subscriptions_\d{4}-\d{2}-\d{2}\.csv$/);
  expect(subscriptions.contents.split(/\r?\n/, 1)[0]).toBe(
    'Name,Provider,Category,Cost,Billing Cycle,Start Date,Next Renewal,Total Licenses,Used Licenses,Utilization %,Monthly Equivalent,Annual Equivalent,Status,Auto Renew',
  );
  expect(subscriptions.contents).toContain('Google Workspace');
  expect(subscriptions.contents).not.toContain('Microsoft 365');
});

test('asset QR label preview, PNG download, and PDF print response work', async ({ page }) => {
  await signIn(page);
  await page.goto('/assets/1');
  await expect(page.getByRole('heading', { name: 'QR label' })).toBeVisible();
  const preview = page.getByRole('img', { name: /QR code for/ });
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);

  const [pngDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download PNG' }).click(),
  ]);
  expect(pngDownload.suggestedFilename()).toMatch(/_qr\.png$/);

  const popupPromise = page.waitForEvent('popup');
  const responsePromise = page.waitForResponse((response) => response.url().includes('/label.pdf'));
  await page.getByRole('button', { name: 'Print label' }).click();
  const [popup, pdfResponse] = await Promise.all([popupPromise, responsePromise]);
  expect(pdfResponse.headers()['content-type']).toContain('application/pdf');
  expect(popup.isClosed()).toBe(false);
  await capture(page, 'bonus-asset-qr.png');

  await page.goto('/assets');
  await page.getByRole('button', { name: 'Print QR labels' }).click();
  await page.getByRole('checkbox', { name: 'Select AST-001' }).click();
  const sheetPopupPromise = page.waitForEvent('popup');
  const sheetResponsePromise = page.waitForResponse((response) =>
    response.url().includes('/qr-sheet.pdf'),
  );
  await page.getByRole('button', { name: 'Print selected' }).click();
  const [sheetPopup, sheetResponse] = await Promise.all([sheetPopupPromise, sheetResponsePromise]);
  expect(sheetResponse.headers()['content-type']).toContain('application/pdf');
  expect(sheetPopup.isClosed()).toBe(false);
  await sheetPopup.close();
});

test('scanned asset route returns to its record after login', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/assets/1');
  await expect(page).toHaveURL(/\/login\?next=%2Fassets%2F1/);
  await page.getByLabel(/Work email/i).fill('admin@example.test');
  await page.getByLabel(/^Password/i).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/assets\/1$/);
  await expect(page.getByRole('heading', { name: 'QR label' })).toBeVisible();
});

test('admin edits monthly budget and viewer sees read-only controls', async ({ page, request }) => {
  const budgetResponse = await request.get(`${API_BASE}/budgets/comparison?months=12`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  expect(budgetResponse.ok()).toBeTruthy();
  const budgetPayload = (await budgetResponse.json()) as {
    data: { months: Array<{ month: string; budget: string }> };
  };
  const record = budgetPayload.data.months[0];
  if (!record) throw new Error('The API returned no months to edit.');

  await signIn(page);
  await page.goto('/budgets');
  await expect(page.getByRole('heading', { name: 'Budgets', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Edit .* budget/ }).first()).toBeVisible();
  await capture(page, 'bonus-budgets-admin.png');
  await page
    .getByRole('button', { name: /Edit .* budget/ })
    .first()
    .click();
  const editInput = page.getByRole('textbox', { name: /Budget for/ }).first();
  await editInput.fill('888888.88');
  await page
    .getByRole('button', { name: /Save .* budget/ })
    .first()
    .click();
  await expect(page.getByText('Monthly budget saved.', { exact: true })).toBeVisible();

  await page
    .getByRole('button', { name: /Edit .* budget/ })
    .first()
    .click();
  await page
    .getByRole('textbox', { name: /Budget for/ })
    .first()
    .fill(record.budget);
  await page
    .getByRole('button', { name: /Save .* budget/ })
    .first()
    .click();
  await expect(page.getByText('Monthly budget saved.', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await signIn(page, 'viewer@example.test');
  await page.goto('/budgets');
  await expect(page.getByRole('button', { name: /Edit .* budget/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save default' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Default monthly budget' })).toBeDisabled();
  await capture(page, 'bonus-budgets-viewer.png');
});

test('seeded recommendations are visible with estimate labels and savings caption', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/recommendations');
  await expect(page.getByRole('heading', { name: 'Recommendations' })).toBeVisible();
  await expect(
    page.getByText('Estimates based on current license usage. Not guaranteed savings.'),
  ).toBeVisible();
  await expect(page.locator('article').first()).toBeVisible();
  await expect(page.getByText('Estimate', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open subscription' }).first()).toBeVisible();
  await expect(page.getByText(/current monthly-equivalent cost is ₹3,000\.00/)).toBeVisible();
  await capture(page, 'bonus-recommendations.png');
});

test('admin reminder run renders the result summary', async ({ page }) => {
  await signIn(page);
  await page.goto('/reminders');
  await expect(page.getByRole('heading', { name: 'Reminder settings' })).toBeVisible();
  await page.getByRole('button', { name: 'Run now' }).click();
  await expect(page.getByText(/Last run:/)).toBeVisible();
  await capture(page, 'bonus-reminders.png');
});

test('admin user management creates users and supports role, reset, and status changes', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/users');
  await expect(page.getByRole('heading', { name: 'Users', exact: true })).toBeVisible();
  await expect(page.getByRole('table').getByText('Only active administrator')).toBeVisible();
  await capture(page, 'bonus-users-admin.png');

  const email = `bonus-${Date.now()}@example.test`;
  await page.getByRole('button', { name: 'Create user' }).click();
  const createDialog = page.getByRole('dialog', { name: 'Create user' });
  await createDialog.getByLabel('Email').fill(email);
  await createDialog.getByLabel('Full name').fill('Bonus Acceptance User');
  await createDialog.getByLabel('Temporary password').fill('Temp-Password-For-E2E-1!');
  await createDialog.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('User created.', { exact: true })).toBeVisible();

  const userRow = page.getByRole('row', { name: new RegExp(email) });
  await expect(userRow).toBeVisible();
  await userRow.getByRole('combobox', { name: `Role for ${email}` }).click();
  await page.getByRole('option', { name: 'Manager' }).click();
  await expect(page.getByText('User role updated.', { exact: true })).toBeVisible();

  await userRow.getByRole('button', { name: `Reset password for ${email}` }).click();
  const resetDialog = page.getByRole('dialog', { name: 'Reset password' });
  await resetDialog.getByLabel('New temporary password').fill('Reset-Password-For-E2E-2!');
  await resetDialog.getByRole('button', { name: 'Reset password' }).click();
  await expect(page.getByText('Password reset.', { exact: true })).toBeVisible();

  await userRow.getByRole('button', { name: `Deactivate ${email}` }).click();
  const confirm = page.getByRole('alertdialog');
  await confirm.getByRole('button', { name: 'Deactivate account' }).click();
  await expect(page.getByText('User deactivated.', { exact: true })).toBeVisible();
  await expect(userRow.getByText('Inactive')).toBeVisible();
  await userRow.getByRole('button', { name: `Activate ${email}` }).click();
  await expect(page.getByText('User reactivated.', { exact: true })).toBeVisible();
});

test('command palette searches and opens a subscription with keyboard navigation', async ({
  page,
}) => {
  await signIn(page);
  await page.keyboard.press('Control+k');
  const searchDialog = page.getByRole('dialog', { name: 'Search workspace' });
  await expect(searchDialog).toBeVisible();
  const input = searchDialog.getByRole('textbox', {
    name: 'Search assets, employees, and subscriptions',
  });
  await input.fill('Google Workspace');
  const result = page.getByRole('button', { name: /Google Workspace/ }).first();
  await expect(result).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/subscriptions\/\d+$/);
  await expect(page.getByRole('heading', { name: 'Google Workspace' })).toBeVisible();
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
});
