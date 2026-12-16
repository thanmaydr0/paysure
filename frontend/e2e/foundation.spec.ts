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

test('captures login, empty app shell (1440 and 390), and dev /__kit against live backend', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  // 1. Visit / while signed out -> redirects to /login
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.screenshot({ path: screenshotPath('login-1440.png'), fullPage: true });

  // 2. Test show/hide password and invalid login error under password field
  const emailInput = page.getByLabel(/Work email/i);
  const passwordInput = page.getByLabel(/^Password/i);
  await emailInput.fill('admin@example.test');
  await passwordInput.fill('wrong-password-123');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(passwordInput).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(passwordInput).toHaveAttribute('type', 'password');

  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText(/Invalid email or password/i);
  await page.screenshot({ path: screenshotPath('login-error-1440.png'), fullPage: true });

  // 3. Sign in with seeded admin user against real backend
  const demoPassword = process.env.SEED_DEMO_PASSWORD ?? 'demo-only-change-me';
  await passwordInput.fill(demoPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL('http://localhost:5173/');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu' })).toContainText(
    'Demo Administrator',
  );

  // 4. Empty app shell at 1440 width
  await page.screenshot({ path: screenshotPath('shell-1440.png'), fullPage: false });

  // 5. Empty app shell at 390 width + open mobile drawer
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Open navigation menu' })).toBeVisible();
  await page.screenshot({ path: screenshotPath('shell-390.png'), fullPage: false });

  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Workspace navigation' })).toBeVisible();
  // Allow the 120ms drawer entrance animation to settle before capture
  await page.waitForTimeout(180);
  await page.screenshot({ path: screenshotPath('shell-390-drawer.png'), fullPage: false });
  await page.keyboard.press('Escape');

  // 6. Dev-only /__kit route at 1440 and 390 widths (mounted only when import.meta.env.DEV is true)
  if (process.env.PLAYWRIGHT_USE_PREVIEW !== '1') {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/__kit');
    await expect(page.getByRole('heading', { name: 'Component & Token Reference' })).toBeVisible();
    await expect(page.getByText('AST-0042').first()).toBeVisible();
    await page.screenshot({ path: screenshotPath('kit-1440.png'), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: screenshotPath('kit-390.png'), fullPage: true });
  }

  expect(pageErrors).toEqual([]);
  // Ignore expected 401 console network error from the negative password test
  const unexpectedConsoleErrors = consoleErrors.filter(
    (entry) => !entry.includes('401') && !entry.includes('Unauthorized'),
  );
  expect(unexpectedConsoleErrors).toEqual([]);
});
