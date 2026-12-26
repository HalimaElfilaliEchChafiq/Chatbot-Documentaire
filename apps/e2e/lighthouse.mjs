// Audits the main pages with Lighthouse, signed in, and writes reports/lighthouse.json: node lighthouse.mjs
import { chromium } from '@playwright/test';
import { execSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import lighthouse, { desktopConfig } from 'lighthouse';

const site = process.env.E2E_URL ?? 'http://localhost:3100';
const password = process.env.ORGRAG_DEMO_PASSWORD ?? 'northwind-demo';
const PORT = 9333;
const RUNS = 3;
const PAGES = ['/ask', '/library', '/access', '/admin?tab=evaluation', '/sign-in'];
const CATEGORIES = ['performance', 'accessibility', 'best-practices'];
const git = (command) => execSync(`git ${command}`, { encoding: 'utf8' }).trim();

const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];

// The default profile of the browser is shared with the tabs that Lighthouse opens, so the session is too.
const browser = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'orgrag-lighthouse-')), {
  channel: process.env.E2E_CHANNEL,
  args: [`--remote-debugging-port=${PORT}`],
});
const page = await browser.newPage();
await page.goto(`${site}/sign-in`);
await page.getByLabel('Work email').fill('nora.quinn@northwind.example');
await page.getByLabel('Password').fill(password);
await page.getByRole('button', { name: 'Sign in' }).click();
await page.waitForURL('**/ask');
await page.close();

const pages = [];
for (const path of PAGES) {
  // A signed-in visitor is sent on to the application, so the sign-in page comes last, without a session.
  if (path === '/sign-in') await browser.clearCookies();
  const results = [];
  for (let run = 0; run < RUNS; run += 1) {
    const { lhr } = await lighthouse(
      `${site}${path}`,
      { port: PORT, disableStorageReset: true, onlyCategories: CATEGORIES, logLevel: 'error' },
      desktopConfig,
    );
    if (new URL(lhr.finalDisplayedUrl).pathname !== new URL(path, site).pathname) {
      throw new Error(`${path} led to ${lhr.finalDisplayedUrl}`);
    }
    results.push(lhr);
  }
  const measure = (audit) => median(results.map(({ audits }) => audits[audit].numericValue));
  const summary = {
    path,
    ...Object.fromEntries(
      CATEGORIES.map((name) => [
        name,
        Math.round(median(results.map(({ categories }) => categories[name].score)) * 100),
      ]),
    ),
    largest_contentful_paint_ms: Math.round(measure('largest-contentful-paint')),
    total_blocking_time_ms: Math.round(measure('total-blocking-time')),
    cumulative_layout_shift: Number(measure('cumulative-layout-shift').toFixed(3)),
    failed: results[0].categories.performance
      ? Object.values(results[0].audits)
          .filter(({ score, scoreDisplayMode }) => scoreDisplayMode === 'binary' && score === 0)
          .map(({ id }) => id)
      : [],
  };
  pages.push(summary);
  console.info(summary);
}
await browser.close();

const changed = git('status --porcelain')
  .split('\n')
  .filter((line) => line && !/^...(reports|docs)\//.test(line));
const report = {
  generated_at: new Date().toISOString(),
  commit: git('rev-parse --short HEAD'),
  uncommitted_changes: changed.length > 0,
  command: 'node apps/e2e/lighthouse.mjs',
  preset: 'desktop',
  runs_per_page: RUNS,
  pages,
};
writeFileSync(
  join(import.meta.dirname, '../../reports/lighthouse.json'),
  `${JSON.stringify(report, null, 2)}\n`,
);
