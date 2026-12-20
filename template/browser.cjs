const { expect } = require('@playwright/test');

module.exports = async function checkSample({ page }) {
  await page.getByLabel('Task title').fill('Local browser check');
  await page.getByRole('button', { name: 'Save task' }).click();
  await expect(page.getByRole('status')).toHaveText('Task saved.');
};
