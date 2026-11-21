import {defineConfig} from 'playwright/test';
import {resolve} from 'node:path';
const run = process.env.E2E_RUN_DIRECTORY;
if (!run || !process.env.E2E_BASE_URL) throw Error('Use npm run test:e2e so the run and data lifetimes are explicit.');
export default defineConfig({
  testDir: import.meta.dirname, testMatch: 'flows.spec.mjs', fullyParallel: false, workers: 1,
  retries: 0, timeout: 90_000, expect: {timeout: 15_000},
  outputDir: resolve(run, 'artifacts'),
  reporter: [['list'], ['./reporter.mjs'], ['html', {outputFolder: resolve(run, 'playwright'), open: 'never'}]],
  use: {baseURL: process.env.E2E_BASE_URL, viewport: {width: 1440, height: 1000},
    screenshot: 'only-on-failure', trace: 'retain-on-failure',
    launchOptions: process.env.E2E_CHROME ? {executablePath: process.env.E2E_CHROME} : {}}
});
