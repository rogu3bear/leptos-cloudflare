#!/usr/bin/env node
// Check the demo page of a running local preview: node check.cjs <origin>
const assert = require('node:assert/strict');
const { webkit } = require('@playwright/test');

(async () => {
  const url = new URL('/ui', process.argv[2]).href;
  const response = await fetch(url);
  const html = await response.text();
  assert.equal(response.status, 200);
  for (const text of ['Clicked', 'data-name="Card"', '<dialog', '<svg', 'name="name"']) {
    assert(html.includes(text), `Server HTML lacks ${text}`);
  }
  assert(!/\sstyle=/.test(html), 'The content security policy blocks style attributes');

  const browser = await webkit.launch();
  try {
    const page = await browser.newPage();
    const problems = [];
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => {
      if (['error', 'warning'].includes(message.type())) problems.push(message.text());
    });
    await page.goto(url);
    await page.waitForFunction(() => performance.getEntriesByName('leptos:hydrated').length === 1);
    await page.getByRole('button', { name: 'Clicked' }).click();
    assert.match(await page.getByRole('button', { name: 'Clicked' }).innerText(), /1/);

    // Outline buttons inherit their text color, which must not be the filled button's.
    const color = element => getComputedStyle(element).color;
    const text = await page.locator('h1').evaluate(color);
    for (const name of ['Reset', 'Open dialog']) {
      assert.equal(await page.getByRole('button', { name }).evaluate(color), text, `${name} is hard to read`);
    }

    await page.getByRole('button', { name: 'Open dialog' }).click();
    const dialog = page.getByRole('dialog', { name: 'About this dialog' });
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'Close dialog' }).click();
    await dialog.waitFor({ state: 'hidden' });

    await page.getByLabel('Name').fill('Ada');
    await page.getByRole('button', { name: 'Send' }).click();
    await page.getByText('Name accepted.').waitFor();
    assert.deepEqual(problems, []);
    // Playwright adds its own style element for a screenshot, so take it last.
    if (process.argv[3]) await page.screenshot({ path: process.argv[3], fullPage: true });
  } finally {
    await browser.close();
  }
  console.log('[rust-ui] server HTML, hydration, button, dialog and form passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
