// Captures the key screens for the documentation: node screenshots.mjs [output folder] [part of a name]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const [output = '../../docs/screenshots', only = ''] = process.argv.slice(2);
const site = process.env.E2E_URL ?? 'http://localhost:3100';
const password = process.env.ORGRAG_DEMO_PASSWORD ?? 'northwind-demo';
const DESKTOP = { width: 1920, height: 1080 };
const PHONE = { width: 390, height: 844 };
mkdirSync(output, { recursive: true });

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL });

async function signIn(name, viewport) {
  const page = await (
    await browser.newContext({
      viewport,
      reducedMotion: 'reduce',
      isMobile: viewport === PHONE,
      hasTouch: viewport === PHONE,
    })
  ).newPage();
  await page.goto(`${site}/sign-in`);
  if (!name) return page;
  await page.getByLabel('Work email').fill(`${name}@northwind.example`);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/ask');
  return page;
}

async function ask(page, question) {
  await page.getByLabel('Your question').fill(question);
  await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await page
    .getByRole('article')
    .last()
    .getByRole('button', { name: /^(Ask again|Rephrase the question)$/ })
    .waitFor({ timeout: 180_000 });
}

const settled = async (page) => {
  await page.waitForLoadState('networkidle');
  await page.getByRole('status', { name: /Loading/ }).waitFor({ state: 'hidden' });
};

const shots = {
  'sign-in': async () => signIn(null, DESKTOP),
  'ask-empty': async () => signIn('priya.nair', DESKTOP),
  'answer-pdf': async () => {
    const page = await signIn('priya.nair', DESKTOP);
    await ask(page, 'How quickly do I have to report a lost phone, and to whom?');
    await page
      .getByRole('article')
      .last()
      .getByRole('button', { name: /^Source 1/ })
      .first()
      .click();
    await page.locator('canvas').first().waitFor();
    return page;
  },
  'answer-recording': async () => {
    const page = await signIn('priya.nair', DESKTOP);
    await ask(page, 'How many arms can the service team do in a week, according to the weekly meeting?');
    await page
      .getByRole('article')
      .last()
      .getByRole('button', { name: /^Source \d+: Motion/ })
      .first()
      .click();
    return page;
  },
  refusal: async () => {
    const page = await signIn('hannah.cole', DESKTOP);
    await ask(page, 'How many arms can the service team do in a week, according to the weekly meeting?');
    return page;
  },
  library: async () => {
    const page = await signIn('priya.nair', DESKTOP);
    await page.goto(`${site}/library`);
    return page;
  },
  access: async () => {
    const page = await signIn('nora.quinn', DESKTOP);
    await page.goto(`${site}/access`);
    await page.getByRole('button', { name: /Daniel Okafor/ }).click();
    await page.getByRole('complementary', { name: /Daniel Okafor/ }).waitFor();
    return page;
  },
  'access-manager': async () => {
    const page = await signIn('priya.nair', DESKTOP);
    await page.goto(`${site}/access`);
    return page;
  },
  ...Object.fromEntries(
    ['requests', 'audit', 'evaluation'].map((tab) => [
      `admin-${tab}`,
      async () => {
        const page = await signIn('nora.quinn', DESKTOP);
        await page.goto(`${site}/admin?tab=${tab}`);
        return page;
      },
    ]),
  ),
  'phone-ask': async () => signIn('priya.nair', PHONE),
  'phone-library': async () => {
    const page = await signIn('priya.nair', PHONE);
    await page.goto(`${site}/library`);
    return page;
  },
  'phone-access': async () => {
    const page = await signIn('priya.nair', PHONE);
    await page.goto(`${site}/access`);
    return page;
  },
};

for (const [name, prepare] of Object.entries(shots)) {
  if (!name.includes(only)) continue;
  const page = await prepare();
  await settled(page);
  await page.screenshot({ path: `${output}/${name}.png` });
  await page.context().close();
  process.stdout.write(`${name}\n`);
}
await browser.close();
