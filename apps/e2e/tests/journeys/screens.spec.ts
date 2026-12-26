import { expect, expectAccessible, signIn, test } from '../support';

const SCREENS = [
  ['/ask', 'What do you need to know?'],
  ['/library', 'Library'],
  ['/access', 'Who can open what'],
  ['/admin', 'Admin'],
  ['/admin?tab=audit', 'Admin'],
  ['/admin?tab=evaluation', 'Admin'],
] as const;

test('the sign-in page is accessible and explains a wrong password', async ({ page }) => {
  await page.goto('/sign-in');
  await expectAccessible(page);
  await page.getByLabel('Work email').fill('nora.quinn@northwind.example');
  await page.getByLabel('Password').fill('not the password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Email or password is incorrect.')).toBeVisible();
});

test('every screen is accessible at desktop and phone width', async ({ page }) => {
  await signIn(page, 'nora.quinn');
  for (const [path, heading] of SCREENS) {
    for (const width of [1366, 390]) {
      await test.step(`${path} at ${width}`, async () => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expect(page.getByRole('status', { name: /Loading/ })).toHaveCount(0);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        await expectAccessible(page);
      });
    }
  }
});

test('the command palette finds a document from the keyboard', async ({ page }) => {
  await signIn(page, 'nora.quinn');
  await expect(page.getByLabel('Your question')).toBeFocused();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('information sec');
  await expect(page.getByRole('option', { name: /Information Security/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/library\?document=/);
  await expect(page.getByRole('complementary', { name: /Information Security/ })).toBeVisible();
});
