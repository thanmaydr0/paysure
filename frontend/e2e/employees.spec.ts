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

test('employees CRUD, validation, filtering, deactivation guard, and screenshots at 1440 and 390', async ({
  page,
}) => {
  const uniqueSuffix = Date.now().toString().slice(-5);
  const newEmployeeId = `EMP-${uniqueSuffix}`;
  const newEmployeeEmail = `priya.${uniqueSuffix}@example.com`;
  const customDept = `Platform-${uniqueSuffix}`;

  // 1. Login as seeded admin
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'demo-only-change-me';
  await page.getByLabel(/Work email/i).fill('admin@example.test');
  await page.getByLabel(/^Password/i).fill(demoPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL('http://localhost:5173/');

  // 2. Navigate to /employees and capture initial 1440 screenshot
  await page.getByRole('link', { name: 'Employees' }).click();
  await expect(page).toHaveURL(/\/employees/);
  await expect(page.getByRole('heading', { name: 'Employees' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Aarav Menon' }).first()).toBeVisible();
  await page.screenshot({ path: screenshotPath('employees-1440.png'), fullPage: true });

  // 3. Create employee with a new department
  await page.getByRole('button', { name: 'Add employee' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();

  await drawer.getByLabel(/Employee Name/i).fill('Priya Nair');
  await drawer.getByLabel(/Employee ID/i).fill(newEmployeeId);
  await drawer.getByLabel(/^Email/i).fill(newEmployeeEmail);
  await drawer.getByRole('combobox', { name: /Department/i }).click();
  await page.getByPlaceholder('Search or type new department').fill(customDept);
  await page.getByRole('option', { name: new RegExp(`Use "${customDept}"`) }).click();

  await drawer.getByRole('button', { name: 'Create employee' }).click();
  await expect(page.getByText(`Employee ${newEmployeeId} created.`, { exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: newEmployeeId })).toBeVisible();

  // 4. Duplicate employee ID shows server 409 error on Employee ID field
  await page.getByRole('button', { name: 'Add employee' }).click();
  const dupDrawer = page.getByRole('dialog');
  await dupDrawer.getByLabel(/Employee Name/i).fill('Duplicate Check');
  await dupDrawer.getByLabel(/Employee ID/i).fill(newEmployeeId);
  await dupDrawer.getByLabel(/^Email/i).fill(`dup.${uniqueSuffix}@example.com`);
  await dupDrawer.getByRole('combobox', { name: /Department/i }).click();
  await page.getByRole('option', { name: 'Engineering' }).click();
  await dupDrawer.getByRole('button', { name: 'Create employee' }).click();
  await expect(
    dupDrawer.getByText('An employee with this employee ID already exists'),
  ).toBeVisible();
  await dupDrawer.getByRole('button', { name: 'Cancel' }).click();

  // 5. Filter by custom department, then edit department to Engineering
  await page.getByRole('combobox', { name: 'Filter by department' }).click();
  await page.getByRole('option', { name: customDept }).click();
  await expect(page).toHaveURL(new RegExp(`department=${customDept}`));
  await expect(page.getByRole('cell', { name: 'Priya Nair' }).first()).toBeVisible();

  await page.getByRole('cell', { name: 'Priya Nair' }).first().click();
  const editDrawer = page.getByRole('dialog');
  await expect(editDrawer).toBeVisible();
  await editDrawer.getByRole('combobox', { name: /Department/i }).click();
  await page.getByRole('option', { name: 'Engineering' }).click();
  await editDrawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(`Employee ${newEmployeeId} updated.`, { exact: true })).toBeVisible();

  // Clear filters so full list is visible again
  await page.getByRole('button', { name: 'Clear filters' }).first().click();
  await expect(page.getByRole('cell', { name: 'Aarav Menon' }).first()).toBeVisible();

  // 6. Attempt to deactivate Aarav Menon while holding assets -> blocked with 409 message & asset links
  await page.getByRole('cell', { name: 'Aarav Menon' }).first().click();
  const aaravDrawer = page.getByRole('dialog');
  await expect(aaravDrawer.getByText('Assets currently held')).toBeVisible();
  await expect(aaravDrawer.getByRole('link', { name: /AST-001/i }).first()).toBeVisible();
  await page.screenshot({ path: screenshotPath('employees-drawer-1440.png'), fullPage: true });

  await aaravDrawer.getByRole('combobox', { name: /Employment Status/i }).click();
  await page.getByRole('option', { name: 'Inactive' }).click();
  await aaravDrawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    aaravDrawer.getByText(/Employee cannot be made inactive while holding assets/i).first(),
  ).toBeVisible();
  await aaravDrawer.getByRole('button', { name: 'Cancel' }).click();

  // 7. Capture 390px mobile view
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(80);
  await page.screenshot({ path: screenshotPath('employees-390.png'), fullPage: true });
});
