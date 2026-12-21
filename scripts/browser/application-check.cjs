const { expect } = require('@playwright/test');

// Keep the app's primary workflow in this test as the product develops.
module.exports = async function checkApplication({ page, interactive }) {
  await expect(page.locator('main')).toBeVisible();
  await require('../../template/browser.cjs')({ page, interactive });
};
