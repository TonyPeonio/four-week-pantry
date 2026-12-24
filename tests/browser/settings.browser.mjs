import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { go, idle, mealNames, openDemo, saved, start, stop, visit } from './site.mjs';

let url;
before(async () => { url = await start(); });
after(stop);

const setNumber = async (page, label, value) => {
  await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByLabel(label, { exact: true }).press('Enter');
};

test('budget changes take effect at once and survive a reload', async () => {
  const { page, done } = await visit(url);
  await openDemo(page);
  await go(page, 'settings');
  await setNumber(page, 'Four-week target', '640');
  await go(page, 'budget');
  assert.match(await page.locator('.hero-number').textContent(), /of \$640/);
  assert.equal(await page.getByText('Over your target').count(), 1);
  // Over the preferred budget, savings are offered without asking, and the overrun is explained.
  await page.locator('.ideas li').first().waitFor({ timeout: 40_000 });
  assert.ok((await page.locator('.reasons li').count()) >= 1);

  await go(page, 'settings');
  await setNumber(page, 'Four-week limit', 'abc');
  await page.getByText(/Enter a number from/).waitFor();
  assert.equal((await saved(page)).kv.settings.fourWeekUpperCents, 100_000, 'nonsense is never saved');
  await setNumber(page, 'Four-week limit', '600');
  assert.equal(await page.getByLabel('Four-week target').inputValue(), '600', 'the range stays the right way up');
  await setNumber(page, 'Usual week, up to', '300');
  await page.getByRole('button', { name: 'Use those amounts' }).click();
  await page.waitForTimeout(500);
  await page.reload();
  await page.locator('main.settings').waitFor();
  assert.equal(await page.getByLabel('Four-week limit').inputValue(), '1200');
  assert.equal(await page.getByLabel('Year, up to').inputValue(), '15600');
  await done();
});

test('a food that is ruled out leaves the plan, and only those meals change', async () => {
  const { page, done } = await visit(url);
  await openDemo(page);
  await go(page, 'settings?tab=food');
  await page.getByRole('checkbox', { name: 'Fish', exact: true }).check();
  await page.getByText(/planned meals? uses? something you have ruled out/).waitFor();
  await go(page, 'meals?week=2026-12-31');
  const before = await mealNames(page);
  await page.getByRole('button', { name: /^Replace (it|them)$/ }).click();
  await page.getByText(/something you have ruled out/).waitFor({ state: 'detached', timeout: 40_000 });
  await idle(page);
  const after = await mealNames(page);
  assert.ok(!after.some((n) => /salmon|tuna|tilapia|cod|fish/i.test(n)), after.join(', '));
  before.forEach((name, i) => { if (!/salmon|tuna|tilapia|cod|fish/i.test(name)) assert.equal(after[i], name); });
  await done();
});

test('household, units, prices and recipes can all be changed', async () => {
  const { page, done } = await visit(url);
  await openDemo(page);
  await go(page, 'settings?tab=household');
  await page.getByRole('button', { name: 'More: People in the household' }).click();
  assert.equal(await page.locator('.person').count(), 4);
  await go(page, 'meals');
  await page.locator('.day.today .meal').nth(2).click();
  assert.equal(await page.locator('.portions tbody tr').count(), 4);
  await page.getByRole('button', { name: 'Add to favorites' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await go(page, 'settings?tab=household');
  await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
  assert.equal(await page.locator('.person').count(), 3);

  await go(page, 'settings?tab=food');
  await page.getByRole('radio', { name: 'Grams and kilograms' }).check();
  await go(page, 'pantry');
  assert.match(await page.locator('.lots button span').first().textContent(), /\d (g|kg|mL|L)\b|egg/);

  await go(page, 'settings?tab=prices');
  await page.getByLabel('Search foods').fill('white rice');
  const price = page.getByLabel(/^Price of White rice/).first();
  await price.fill('9.99');
  await price.press('Enter');
  await page.getByText(/You set this/).waitFor();
  assert.ok(Object.values((await saved(page)).kv.prices).some((p) => p.cents === 999 && p.source === 'manual'));

  await go(page, 'settings?tab=recipes');
  await page.getByRole('button', { name: 'Add your recipe' }).click();
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await page.getByText('Give the recipe a name.').waitFor();
  await page.getByLabel('Name', { exact: true }).fill('Grandma’s egg rice');
  await page.getByLabel('Ingredient 1', { exact: true }).selectOption({ label: 'White rice, long-grain, enriched' });
  await page.getByLabel('Amount').fill('2');
  await page.getByRole('button', { name: 'Add an ingredient' }).click();
  await page.getByLabel('Ingredient 2', { exact: true }).selectOption({ label: 'Eggs, large' });
  await page.getByLabel('Amount').nth(1).fill('8');
  await page.getByText(/One serving: about \d+ calories/).waitFor();
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.match(await page.locator('.recipes li').first().textContent(), /Grandma’s egg rice/);
  await go(page, 'meals');
  await page.locator('.day.today .meal').nth(2).click();
  await page.getByRole('button', { name: 'Swap' }).click();
  await page.getByLabel('Search by meal or ingredient').fill('grandma');
  await page.locator('.picker button').first().click();
  assert.equal(await page.locator('dialog h2').textContent(), 'Grandma’s egg rice');
  await page.getByRole('button', { name: 'Close' }).click();
  await done();
});

test('a backup restores everything after the browser is wiped', async () => {
  const { page, done } = await visit(url);
  await openDemo(page);
  const before = await saved(page);
  await go(page, 'settings?tab=data');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup file' }).click()]);
  assert.match(download.suggestedFilename(), /^four-week-pantry-\d{4}-\d\d-\d\d\.json$/);
  const file = await readFile(await download.path());

  await page.getByRole('button', { name: 'Erase everything' }).click();
  await page.locator('dialog').getByRole('button', { name: 'Erase everything' }).click();
  await page.getByRole('heading', { name: /A grocery budget that looks at four weeks/ }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Skip the plan for now' }).click();
  await go(page, 'settings?tab=data');

  const upload = (buffer) => page.getByLabel('Backup file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer });
  await upload(Buffer.from('{"hello":1}'));
  await page.getByText('That file was not restored').waitFor();
  await upload(file);
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await page.locator('main.budget').waitFor();
  const after = await saved(page);
  for (const table of ['purchases', 'lots', 'events', 'foodLogs', 'days']) assert.deepEqual(after[table], before[table], table);
  assert.deepEqual(after.kv.settings, before.kv.settings);
  await done();
});

test('two open tabs do not overwrite each other', async () => {
  const { page, context, done } = await visit(url);
  await openDemo(page);
  await saved(page);
  const other = await context.newPage();
  await other.clock.setFixedTime(new Date('2026-12-24T10:00:00'));
  await other.goto(`${url}#/settings`);
  await setNumber(other, 'Four-week target', '850');
  await page.waitForFunction(() => document.querySelector('.hero-number')?.textContent.includes('$850'));
  await go(page, 'settings');
  await setNumber(page, 'Usual week, from', '210');
  await other.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => i.value === '210'));
  const { settings } = (await saved(page)).kv;
  assert.deepEqual([settings.fourWeekTargetCents, settings.weeklyMinCents], [85_000, 21_000]);
  await done();
});
