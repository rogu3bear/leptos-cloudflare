const { expect } = require('@playwright/test');

// Add the application's critical workflow here. This file survives detemplating.
module.exports = async function checkApplication({ page }) {
  await expect(page.locator('main')).toBeVisible();
  if (require('node:fs').existsSync(require('node:path').resolve('template/sample.rs'))) {
    await page.getByLabel('Task title').fill('Local browser check');
    await page.getByRole('button', { name: 'Save task' }).click();
    await expect(page.getByRole('status')).toHaveText('Task saved.');
  }
};
