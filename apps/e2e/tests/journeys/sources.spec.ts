import { ask, expect, signIn, test } from '../support';

test('a citation opens the PDF page and marks the passage', async ({ page }) => {
  await signIn(page, 'hannah.cole');
  const answer = await ask(page, 'How long do I have to report a lost laptop?');
  await expect(answer).toContainText(/one hour/i);
  await answer
    .getByRole('button', { name: /^Source \d+: Information Security/ })
    .first()
    .click();
  const panel = page.getByRole('complementary', { name: /Source: Information Security/ });
  await expect(panel.locator('canvas')).toBeVisible();
  await expect(panel.getByTestId('citation-mark').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('a citation opens a recording at the right moment', async ({ page }) => {
  await signIn(page, 'priya.nair');
  const answer = await ask(
    page,
    'How many arms can the service team do in a week, according to the weekly meeting?',
  );
  await expect(answer).toContainText(/twelve|12/i);
  const source = answer.getByRole('region', { name: 'Sources' }).getByRole('button', { name: /Motion/ });
  const [, minutes = '0', seconds = '0'] = /(\d+):(\d+)/.exec(await source.first().innerText()) ?? [];
  const cited = Number(minutes) * 60 + Number(seconds);
  expect(cited).toBeGreaterThan(0);
  await source.first().click();
  const player = page.locator('audio');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expect
    .poll(async () =>
      Math.abs((await player.evaluate((element: HTMLAudioElement) => element.currentTime)) - cited),
    )
    .toBeLessThanOrEqual(1);
});

test('a conversation is kept, continued and deleted', async ({ page }) => {
  await signIn(page, 'adam.fischer');
  await ask(page, 'How many days of annual leave do I get in 2027?');
  await expect(page).toHaveURL(/\/ask\/[0-9a-f-]{36}/);
  const answer = await ask(page, 'And how many of them can be carried over?');
  await expect(answer).toContainText(/\b(8|eight)\b/i);
  await page.reload();
  await expect(page.getByRole('article')).toHaveCount(2);
  const title = 'How many days of annual leave do I get in 2027?';
  await page.getByRole('link', { name: title }).first().hover();
  await page
    .getByRole('button', { name: `Delete conversation: ${title}` })
    .first()
    .click();
  await page.getByRole('button', { name: 'Delete conversation', exact: true }).click();
  await expect(page).toHaveURL(/\/ask$/);
});
