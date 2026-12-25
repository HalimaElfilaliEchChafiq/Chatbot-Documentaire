import { expect, test } from '@playwright/test';

import { expectAccessible } from '../support';

type Index = { entries: Record<string, { id: string; title: string; name: string; type: string }> };

test('every component state is accessible and looks as approved', async ({ page, request }) => {
  const { entries } = (await (await request.get('/index.json')).json()) as Index;
  const stories = Object.values(entries).filter((entry) => entry.type === 'story');
  expect(stories.length).toBeGreaterThan(10);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const { id, title, name } of stories) {
    await test.step(`${title}: ${name}`, async () => {
      await page.goto(`/iframe.html?id=${id}&viewMode=story`);
      await expect(page.locator('#storybook-root > *').first()).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      await expectAccessible(page);
      // Fonts are drawn differently on each system, so pictures are compared on one system only.
      if (process.platform === 'win32') {
        await expect.soft(page).toHaveScreenshot(`${id}.png`, { maxDiffPixelRatio: 0.01 });
      }
    });
  }
});
