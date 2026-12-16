import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.SCREENSHOT_DIR ??
  path.resolve(import.meta.dirname, '..', 'test-results', 'screenshots');

function screenshotPath(filename: string): string {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  return path.join(SCREENSHOT_DIR, filename);
}

async function dismissNotifications(page: Page): Promise<void> {
  const dismissButtons = page.getByRole('button', { name: 'Dismiss notification' });
  while ((await dismissButtons.count()) > 0) {
    await dismissButtons.first().click();
  }
}

test('assets list, create with validation, assign/unassign, maintenance guard, status/notes, URL filters, and screenshots', async ({
  page,
}) => {
  const uniqueSuffix = Date.now().toString().slice(-5);
  const assetCode = `AST-E2E-${uniqueSuffix}`;
  const assetName = `Studio Display ${uniqueSuffix}`;
  const serialNum = `SN-${uniqueSuffix}-PRO`;

  // 1. Login as seeded admin
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'demo-only-change-me';
  await page.getByLabel(/Work email/i).fill('admin@example.test');
  await page.getByLabel(/^Password/i).fill(demoPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('http://localhost:5173/');

  // 2. Navigate to /assets list and capture 1440 screenshot
  await page.getByRole('link', { name: 'IT Assets', exact: true }).click();
  await expect(page).toHaveURL(/\/assets$/);
  await expect(page.getByRole('heading', { name: 'IT Assets' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'AST-001' }).first()).toBeVisible();
  await page.screenshot({ path: screenshotPath('assets-list-1440.png'), fullPage: true });

  // Capture 390px mobile list screenshot
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);
  await page.screenshot({ path: screenshotPath('assets-list-390.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  // 3. Navigate to /assets/new, verify validation errors, then create asset
  await page.getByRole('button', { name: 'New asset' }).click();
  await expect(page).toHaveURL(/\/assets\/new$/);
  await expect(page.getByText('Available (set automatically)')).toBeVisible();

  await page.getByLabel(/Asset Name/i).fill(assetName);
  await page.getByLabel(/Asset ID/i).fill(assetCode);
  await page.getByLabel(/Brand/i).fill('Apple');
  await page.getByLabel(/Model/i).fill('Studio Display 27');
  await page.getByLabel(/Serial Number/i).fill(serialNum);
  await page.getByLabel(/Purchase Date/i).fill('2026-12-01');
  await page.getByLabel(/Purchase Price \(INR\)/i).fill('0');
  await page.getByLabel(/Warranty Expiry Date/i).fill('2026-11-01');
  await page.getByRole('button', { name: 'Register asset' }).click();

  await expect(page.getByText('Purchase price must be greater than zero')).toBeVisible();
  await expect(
    page.getByText('Warranty expiry date cannot be earlier than the purchase date'),
  ).toBeVisible();

  // Verify warranty min tracks purchase date
  await expect(page.getByLabel(/Warranty Expiry Date/i)).toHaveAttribute('min', '2026-12-01');

  await page.screenshot({ path: screenshotPath('assets-create-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(60);
  await page.screenshot({ path: screenshotPath('assets-create-390.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  // Fix invalid fields and submit cleanly
  await page.getByLabel(/Purchase Price \(INR\)/i).fill('159900');
  await page.getByLabel(/Warranty Expiry Date/i).fill('2028-12-01');
  await page.getByRole('button', { name: 'Register asset' }).click();

  await expect(page.getByText(`Asset ${assetCode} registered.`, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/assets\/\d+$/);
  await expect(page.getByRole('heading', { name: assetName })).toBeVisible();
  await dismissNotifications(page);

  // 4. Assign to Active employee; confirm Inactive employees are absent from picker
  await page.getByRole('button', { name: 'Assign' }).first().click();
  const assignDialog = page.getByRole('dialog');
  await expect(assignDialog).toBeVisible();
  await assignDialog.getByRole('combobox', { name: /Active Employee/i }).click();

  await expect(page.getByRole('option', { name: /Diya Shah/i })).toBeVisible();
  await expect(page.getByRole('option', { name: /Ishaan Sen/i })).toHaveCount(0);

  await page.getByRole('option', { name: /Diya Shah/i }).click();
  await assignDialog.getByRole('button', { name: 'Assign asset' }).click();

  await expect(
    page.getByText(`Asset ${assetCode} assigned to Diya Shah.`, { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('diya.shah@example.test')).toBeVisible();
  await dismissNotifications(page);

  // Capture 1440 and 390 detail screenshots while assigned & with history
  await page.screenshot({ path: screenshotPath('assets-detail-1440.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);
  await page.screenshot({ path: screenshotPath('assets-detail-390.png'), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  // 5. Unassign asset from detail page
  await page.getByRole('button', { name: 'Unassign' }).first().click();
  const confirmUnassign = page.getByRole('alertdialog');
  await expect(confirmUnassign).toBeVisible();
  await confirmUnassign.getByRole('button', { name: 'Unassign asset' }).click();

  await expect(page.getByText(`Asset ${assetCode} unassigned.`, { exact: true })).toBeVisible();
  await expect(page.getByText('Not assigned')).toBeVisible();

  // 6. Edit notes explicitly & save
  const notesBox = page.getByLabel('Asset notes');
  await notesBox.fill('Calibrated display retained for design QA.');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.getByRole('button', { name: 'Save notes' }).click();
  await expect(page.getByText('Notes saved.', { exact: true })).toBeVisible();

  // 7. Change status to Retired
  await page.getByRole('combobox', { name: 'Asset lifecycle status' }).click();
  await page.getByRole('option', { name: 'Retired' }).click();
  await expect(
    page.getByText(`Asset ${assetCode} status set to Retired.`, { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Retired assets cannot be assigned.')).toBeVisible();

  // 8. Check Under Maintenance asset cannot be assigned (disabled button + disabled menu action)
  await page.goto('/assets?status=Under+Maintenance');
  await expect(page.getByRole('cell', { name: 'AST-009' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Actions for AST-009' }).click();
  await expect(page.getByRole('menuitem', { name: /Assign\.\.\./i })).toBeDisabled();
  await page.getByRole('menuitem', { name: 'View' }).click();
  await expect(page.getByRole('heading', { name: 'Office network switch' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Assign' }).first()).toBeDisabled();

  // 9. URL-synced filters/search/sort + deep-link refresh persistence
  await page.goto('/assets');
  await page.getByPlaceholder('Search name, ID, or serial').fill('Engineering');
  await expect(page).toHaveURL(/q=Engineering/);
  await page.getByRole('combobox', { name: 'Filter by category' }).click();
  await page.getByRole('option', { name: 'Laptop' }).click();
  await expect(page).toHaveURL(/category=Laptop/);

  await page.getByRole('combobox', { name: 'Sort assets' }).click();
  await page.getByRole('option', { name: 'Purchase Price (High–Low)' }).click();
  await expect(page).toHaveURL(/sort=purchase_price/);
  await expect(page).toHaveURL(/order=desc/);

  await page.reload();
  await expect(page).toHaveURL(/q=Engineering/);
  await expect(page).toHaveURL(/category=Laptop/);
  await expect(page).toHaveURL(/sort=purchase_price/);
  await expect(page.getByPlaceholder('Search name, ID, or serial')).toHaveValue('Engineering');
  await expect(page.getByRole('cell', { name: 'AST-001' }).first()).toBeVisible();
});
