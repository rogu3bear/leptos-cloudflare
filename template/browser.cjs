const { expect } = require('@playwright/test');

module.exports = async function checkSample({ page, interactive }) {
  const title = page.getByLabel('Task title');
  const islands = process.env.LEPTOS_BROWSER_HYDRATION === 'islands';
  if (interactive !== undefined) {
    await expect(page.locator('leptos-island')).toHaveCount(islands ? 1 : 0);
    if (islands) {
      await expect(page.locator('leptos-island #title')).toHaveCount(1);
      await expect(page.locator('leptos-island form')).toHaveCount(0);
    }
    await title.fill('é');
    await expect(page.locator('#hint')).toContainText(interactive ? '2 of 120' : 'Up to 120');
  }
  await title.fill('Local browser check');
  await page.getByRole('button', { name: 'Save task' }).click();
  await expect(page.getByRole('status')).toHaveText('Task saved.');
};
