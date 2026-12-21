module.exports = {
  testDir: __dirname,
  testMatch: '*.spec.cjs',
  outputDir: process.env.LEPTOS_BROWSER_RESULTS,
  timeout: 30_000,
  workers: 1,
  retries: 0,
  use: { browserName: 'webkit', headless: true },
};
