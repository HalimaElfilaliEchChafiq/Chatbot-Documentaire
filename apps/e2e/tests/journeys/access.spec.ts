import { expect, signIn, signOut, test, ask } from '../support';

test('a team file reaches the people above its owner and nobody else', async ({ page }) => {
  const code = `kestrel${Date.now()}`;
  const title = `Gripper trial ${code}`;
  const question = `What is the approval code of the gripper trial ${code}?`;

  await signIn(page, 'daniel.okafor');
  await page.getByRole('link', { name: 'Library' }).click();
  await page.getByRole('button', { name: 'Upload' }).click();
  await page.locator('input[type=file]').setInputFiles({
    name: `${title}.md`,
    mimeType: 'text/markdown',
    buffer: Buffer.from(`# Approval\nThe approval code of the gripper trial ${code} is ${code}-green.`),
  });
  await page.getByRole('radio', { name: /Team/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Upload' }).click();
  const row = page.getByRole('row').filter({ hasText: title });
  await expect(row).toContainText('Ready', { timeout: 120_000 });
  await signOut(page);

  await test.step('a colleague in another team sees nothing', async () => {
    await signIn(page, 'sofia.lindgren');
    await page.getByRole('link', { name: 'Library' }).click();
    await expect(page.getByRole('row').nth(1)).toBeVisible();
    await expect(page.getByText(title)).toHaveCount(0);
    await page.getByRole('link', { name: 'Ask' }).click();
    const answer = await ask(page, question);
    await expect(answer).toContainText('No answer in the documents you can open');
    await expect(answer).not.toContainText(`${code}-green`);
    await signOut(page);
  });

  await test.step('the manager above both reads it and gets the answer', async () => {
    await signIn(page, 'tomas.reyes');
    const answer = await ask(page, question);
    await expect(answer).toContainText(`${code}-green`);
    await answer
      .getByRole('button', { name: /^Source 1:/ })
      .first()
      .click();
    await expect(page.getByRole('complementary', { name: `Source: ${title}` })).toContainText(
      `${code}-green`,
    );
    await signOut(page);
  });

  await test.step('the owner deletes it for everybody', async () => {
    await signIn(page, 'daniel.okafor');
    await page.getByRole('link', { name: 'Library' }).click();
    await page.getByRole('button', { name: title }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByRole('button', { name: 'Delete document' }).click();
    await expect(page.getByText('Document deleted.', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: title })).toHaveCount(0);
  });
});

test('an administrator views the company as somebody else, read-only', async ({ page }) => {
  await signIn(page, 'nora.quinn');
  await page.getByRole('link', { name: 'Access' }).click();
  await page.getByRole('button', { name: /Sofia Lindgren/ }).click();
  await expect(page.getByRole('heading', { name: 'From the people above' })).toBeVisible();
  await page.getByRole('button', { name: 'View as Sofia' }).click();
  await expect(page.getByText('Viewing as Sofia Lindgren')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Library' }).click();
  await expect(page.getByText('Depth camera evaluation')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Upload' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: /Personal/ })).toContainText('0');

  await page.getByRole('button', { name: 'Stop viewing' }).click();
  await expect(page.getByRole('link', { name: 'Admin' })).toBeVisible();
});

test('visitors and members cannot reach what is not theirs', async ({ page, request }) => {
  expect((await request.get('/api/v1/documents')).status()).toBe(401);
  await page.goto('/library');
  await expect(page).toHaveURL(/sign-in\?next=%2Flibrary/);

  await signIn(page, 'hannah.cole');
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  const statuses = await page.evaluate(async () => {
    const calls = ['/audit', '/evaluation'].map((path) => fetch(`/api/v1${path}`, { method: 'HEAD' }));
    return (await Promise.all(calls)).map((response) => response.status);
  });
  expect(statuses.every((status) => status >= 400)).toBe(true);
});
