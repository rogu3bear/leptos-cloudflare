const { test, expect } = require('@playwright/test');

const url = process.env.LEPTOS_BROWSER_ORIGIN + '/patterns/rust-ui';

test('two requests contain usable Rust/UI markup before hydration', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const nonces = new Set();
    for (let i = 0; i < 2; i++) {
      const response = await page.goto(url);
      expect(response.status()).toBe(200);
      const nonce = response.headers()['content-security-policy']?.match(/'nonce-([^']+)'/)?.[1];
      expect(nonce).toBeTruthy();
      nonces.add(nonce);
      const html = await response.text();
      expect(html).toMatch(/<input\b[^>]*data-name="Input"/);
      expect(html).toMatch(/<button\b[^>]*data-name="Button"/);
      expect(html).toContain('nonce="' + nonce + '"');
      await expect(page.getByLabel('Observation')).toHaveAttribute('id', 'note-text');
      const trigger = page.getByRole('button', { name: 'Preview note' });
      await expect(trigger).toHaveAttribute('type', 'submit');
      await expect(trigger).toHaveAttribute('aria-controls', 'note-preview');
      await expect(page.locator('#note-preview')).toHaveAttribute('aria-labelledby', 'preview-heading');
      await expect(page.locator('#note-preview svg')).toHaveCount(1);
    }
    expect(nonces.size).toBe(2);
  } finally {
    await context.close();
  }
});

test('the form and native dialog survive hydration, navigation and reload', async ({ page }) => {
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' || (message.type() === 'warning' && /hydrat|mismatch/i.test(message.text()))) {
      problems.push(message.text());
    }
  });
  await page.exposeFunction('recordViolation', directive => problems.push(directive));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', event => window.recordViolation(event.effectiveDirective));
  });

  const hydrated = () => page.waitForFunction(() => performance.getEntriesByName('leptos:hydrated', 'mark').length > 0);
  await page.goto(url);
  await hydrated();
  const input = page.getByLabel('Observation');
  const trigger = page.getByRole('button', { name: 'Preview note' });
  const dialog = page.getByRole('dialog', { name: 'Your field note' });
  const preview = async text => {
    await input.fill(text);
    await trigger.focus();
    await trigger.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(text);
  };

  // The form is a grid. Its inline-flex child computes to a block-level flex box.
  await expect(trigger).toHaveClass(/\binline-flex\b/);
  await expect(trigger).toHaveCSS('display', 'flex');
  await expect(trigger).toHaveCSS('justify-content', 'center');
  await input.fill('   ');
  await trigger.click();
  await expect(page.getByRole('status')).toContainText('Enter an observation');
  await preview('A heron landed by the bridge');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(input).toHaveValue('A heron landed by the bridge');

  await page.getByRole('link', { name: 'Back to patterns' }).click();
  await page.getByRole('link', { name: 'Try Rust/UI' }).click();
  await expect(input).toHaveValue('');
  await page.setViewportSize({ width: 320, height: 800 });
  await preview('Narrow screen');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'Close preview' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await hydrated();
  await expect(input).toHaveValue('');
  await preview('After reload');
  expect(problems).toEqual([]);
});
