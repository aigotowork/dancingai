/** @aiPurpose Resolve and preflight the Playwright browser executable for project browser checks. */
import {access} from 'node:fs/promises';
import {constants} from 'node:fs';
import {chromium} from 'playwright';

/** Resolve an explicitly configured or Playwright-managed Chromium executable. */
export async function resolveBrowserExecutable() {
  const configured = process.env.PLAYWRIGHT_CHROME_EXECUTABLE?.trim();
  if (configured) {
    await access(configured, constants.X_OK);
    return configured;
  }
  const executable = chromium.executablePath();
  await access(executable, constants.X_OK);
  return executable;
}

/** Fail early with an actionable message before a browser verification starts. */
export async function preflightBrowserExecutable() {
  try {
    return await resolveBrowserExecutable();
  } catch (error) {
    const configured = process.env.PLAYWRIGHT_CHROME_EXECUTABLE?.trim();
    const detail = configured ? `PLAYWRIGHT_CHROME_EXECUTABLE=${configured}` : 'the Playwright-managed Chromium installation';
    throw new Error(`Browser preflight failed: ${detail} is unavailable. Run "pnpm exec playwright install chromium" or set PLAYWRIGHT_CHROME_EXECUTABLE to an executable browser path.`, {cause: error});
  }
}
