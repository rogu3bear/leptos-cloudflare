const { test, expect } = require('@playwright/test');

const mode = process.env.LEPTOS_BROWSER_MODE;
const origin = process.env.LEPTOS_BROWSER_ORIGIN;
const path = process.env.LEPTOS_BROWSER_PATH;
const checkApplication = require('./application-check.cjs');

test('the selected client boots exactly once', async ({ page }) => {
  const errors = [];
  const client = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => {
    if (/\.(?:[cm]?js|wasm)$/.test(new URL(req.url()).pathname)) client.push(req.url());
  });
  const response = await page.goto(origin + path);
  expect(response.status()).toBe(200);
  await expect(page.locator('main')).toHaveCount(1);
  await expect(page.locator('main h1').first()).toBeVisible();
  if (mode === 'no-js') {
    expect(client).toEqual([]);
    await expect(page.locator('script')).toHaveCount(0);
  } else {
    const mark = mode === 'csr' ? 'leptos:mounted' : 'leptos:hydrated';
    await page.waitForFunction(name => performance.getEntriesByName(name, 'mark').length === 1, mark);
    expect(client.some(url => url.endsWith('.wasm'))).toBe(true);
  }
  expect(errors).toEqual([]);
  await checkApplication({ page });
});

if (mode !== 'csr') {
  test.describe('scripts disabled', () => {
    test.use({ javaScriptEnabled: false });
    test('navigation and native forms', async ({ page }) => {
      await page.goto(origin + path);
      await expect(page.locator('main h1').first()).toBeVisible();
      await checkApplication({ page });
    });
  });
}

if (process.env.LEPTOS_TRANSITION_DOCUMENT) {
  test('outgoing document hydrates and writes against the active release', async ({ page }) => {
    const document = JSON.parse(require('node:fs').readFileSync(process.env.LEPTOS_TRANSITION_DOCUMENT, 'utf8'));
    expect(document.baseline).toBe(process.env.LEPTOS_RELEASE_BASELINE);
    const origin = process.env.LEPTOS_BROWSER_ORIGIN;
    let served = false;
    await page.route(origin + document.path, async route => {
      if (served || !route.request().isNavigationRequest()) return route.continue();
      served = true;
      await route.fulfill({ status: 200, headers: document.headers, body: document.body });
    });
    await page.goto(origin + document.path);
    await checkApplication({ page });
    expect(served).toBe(true);
  });
}
