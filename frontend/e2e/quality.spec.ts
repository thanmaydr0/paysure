import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const API_BASE = process.env.VITE_API_BASE_URL ?? 'http://localhost:8000';
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'demo-only-change-me';
const PAGE_PATHS = [
  '/',
  '/employees',
  '/assets',
  '/assets/new',
  '/assets/1',
  '/subscriptions',
  '/subscriptions/new',
  '/subscriptions/1',
  '/budgets',
  '/recommendations',
  '/reminders',
  '/users',
  '/settings/profile',
  '/403',
  '/__kit',
  '/page-does-not-exist',
];

let apiContext: APIRequestContext | null = null;
let adminToken = '';

test.beforeAll(async ({ playwright }) => {
  apiContext = await playwright.request.newContext();
  const response = await apiContext.post(`${API_BASE}/auth/login`, {
    data: { email: 'admin@example.test', password: DEMO_PASSWORD },
  });
  if (!response.ok()) throw new Error('Could not authenticate for the page quality checks.');
  const payload = (await response.json()) as { data: { access_token: string } };
  adminToken = payload.data.access_token;
});

test.afterAll(async () => {
  await apiContext?.dispose();
});

async function authenticate(page: Page): Promise<void> {
  await page.addInitScript((token) => {
    window.sessionStorage.setItem('paysure.access_token', token);
  }, adminToken);
}

test('mandatory pages have no serious or critical accessibility violations', async ({ page }) => {
  test.setTimeout(120_000);
  await authenticate(page);
  const violations: string[] = [];

  await page.goto('/login');
  const loginAudit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  for (const violation of loginAudit.violations) {
    if (violation.impact === 'serious' || violation.impact === 'critical') {
      violations.push(
        `/login: ${violation.id} (${violation.impact}) ${violation.help}\n${violation.nodes
          .map((node) => `  ${node.target.join(', ')}: ${node.html} ${node.failureSummary ?? ''}`)
          .join('\n')}`,
      );
    }
  }

  for (const route of PAGE_PATHS) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    for (const violation of audit.violations) {
      if (violation.impact === 'serious' || violation.impact === 'critical') {
        violations.push(
          `${route}: ${violation.id} (${violation.impact}) ${violation.help}\n${violation.nodes
            .map((node) => `  ${node.target.join(', ')}: ${node.html} ${node.failureSummary ?? ''}`)
            .join('\n')}`,
        );
      }
    }
  }

  expect(violations, violations.join('\n')).toEqual([]);
});

test('mandatory pages fit 360px and 1440px viewports without horizontal page scroll', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await authenticate(page);
  await page.goto('/login');

  const overflow: string[] = [];
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of ['/login', ...PAGE_PATHS]) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const dimensions = await page.evaluate(() => ({
        viewport: window.innerWidth,
        page: document.documentElement.scrollWidth,
        offenders: Array.from(document.querySelectorAll<HTMLElement>('*'))
          .map((element) => ({
            tag: element.tagName.toLowerCase(),
            id: element.id,
            className: typeof element.className === 'string' ? element.className : '',
            text: (element.innerText ?? '').slice(0, 50),
            left: Math.round(element.getBoundingClientRect().left),
            right: Math.round(element.getBoundingClientRect().right),
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth,
          }))
          .filter((element) => element.right > window.innerWidth || element.left < 0)
          .sort((left, right) => right.right - left.right)
          .slice(0, 5),
      }));
      if (dimensions.page > dimensions.viewport) {
        overflow.push(
          `${route} at ${width}px: ${dimensions.page}px document width ${JSON.stringify(dimensions.offenders)}`,
        );
      }
    }
  }

  expect(overflow, overflow.join('\n')).toEqual([]);
});
