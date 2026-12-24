import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { cents, go, idle, mealNames, saved, setUp, start, stop, visit } from './site.mjs';

let url;
before(async () => { url = await start(); });
after(stop);

const weekLinks = (page) => page.locator('.weeks a').evaluateAll((links) => links.map((a) => a.getAttribute('href').slice(2)));

test('a new household starts with the agreed defaults and gets a complete four-week plan', async () => {
  const { page, done } = await visit(url);
  for (const [label, value] of [['Usual week, from', '225'], ['Usual week, up to', '250'], ['Four-week target', '900'], ['Four-week limit', '1000'], ['Year, from', '11700'], ['Year, up to', '13000']]) {
    assert.equal(await page.getByLabel(label).inputValue(), value, label);
  }
  assert.equal(await page.getByRole('group', { name: 'People in the household' }).locator('output').textContent(), '3');
  assert.ok(await page.getByRole('switch', { name: 'Flexible weeks' }).isChecked());
  assert.ok(await page.getByRole('radio', { name: 'Balanced' }).isChecked());

  // A different second person, and rice already in the cupboard.
  const second = page.locator('.person').nth(1);
  await second.getByLabel('Name').fill('Jo');
  await second.getByLabel('Age').fill('67');
  await second.getByLabel('Age').press('Enter');
  await page.getByRole('checkbox', { name: 'White rice' }).check();
  await setUp(page);

  assert.equal(await page.locator('.meal').count(), 28);
  assert.equal(await page.locator('.meal.open').count(), 0);
  for (const week of await weekLinks(page)) {
    await go(page, week);
    assert.equal(await page.locator('.meal:not(.open)').count(), 28, week);
    assert.equal(await page.getByText('Meets all 12 essential targets').count(), 3, week);
  }
  const data = await saved(page);
  assert.equal(data.days.length, 28);
  assert.equal(data.kv.members[1].name, 'Jo');
  assert.equal(data.kv.members[1].age, 67);
  assert.ok(data.lots.some((l) => l.ingredientId === 'white_rice'));

  // Projections appear, and nothing is called spent before a purchase is recorded.
  await go(page, 'budget');
  assert.equal(cents(await page.locator('.hero-number').textContent()), 0);
  const projected = cents(await page.locator('.big-figure').first().textContent());
  assert.ok(projected > 40_000 && projected <= 100_000, `projected ${projected}`);

  // It is all still there after closing and reopening.
  await go(page, 'meals');
  const names = await mealNames(page);
  await page.reload();
  await page.locator('.meal').first().waitFor();
  assert.deepEqual(await mealNames(page), names);
  await done();
});

test('one week can be redone while other weeks, locked meals and eaten meals stay', async () => {
  const { page, done } = await visit(url);
  await setUp(page);
  const first = await mealNames(page);
  const [, second, third] = await weekLinks(page);

  // Eat today's breakfast, one person having half.
  await page.locator('.day.today .meal').first().click();
  await page.getByRole('button', { name: 'Mark as eaten' }).click();
  const half = page.locator('.eaters li').first();
  await half.getByRole('button', { name: /^Less/ }).click();
  await half.getByRole('button', { name: /^Less/ }).click();
  assert.equal(await half.locator('output').textContent(), '50%');
  await page.getByRole('button', { name: 'Mark as eaten' }).click();
  await page.locator('.meal.eaten').waitFor();
  const [log] = (await saved(page)).foodLogs;
  assert.equal(log.recipeName, first[0]);
  const eaten = Object.values(log.portions);
  assert.ok(eaten[0] < eaten[1] * 0.9);

  // Lock tonight's dinner, choose another lunch, and skip tomorrow's dinner.
  await page.locator('.day.today .meal').nth(2).click();
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await page.getByRole('button', { name: 'Unlock' }).waitFor();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.locator('.day').nth(1).locator('.meal').nth(1).click();
  await page.getByRole('button', { name: 'Swap' }).click();
  await page.getByLabel('Search by meal or ingredient').fill('lentil');
  await page.locator('.picker button').first().click();
  const lunch = await page.locator('dialog h2').textContent();
  assert.match(lunch, /lentil|dal/i);
  await page.getByRole('button', { name: 'Close' }).click();
  await page.locator('.day').nth(1).locator('.meal').nth(2).click();
  await page.getByRole('button', { name: 'Eating out' }).click();

  await go(page, second);
  const secondBefore = await mealNames(page);
  await go(page, third);
  const thirdBefore = await mealNames(page);

  await go(page, 'meals');
  const before = await mealNames(page);
  await page.getByRole('button', { name: 'Redo only this week' }).click();
  await idle(page);
  const again = await mealNames(page);
  assert.equal(again[0], first[0], 'eaten breakfast');
  assert.equal(again[2], first[2], 'locked dinner');
  assert.equal(again[5], lunch, 'chosen lunch');
  assert.equal(again[6], 'Not eating at home');
  assert.ok(again.filter((n, i) => n !== first[i]).length >= 8, 'the rest of the week is new');
  await go(page, second);
  assert.deepEqual(await mealNames(page), secondBefore);
  await go(page, third);
  assert.deepEqual(await mealNames(page), thirdBefore);

  // Undo puts the old week back, and the eaten meal can be unmarked.
  await page.getByRole('button', { name: 'Undo' }).click();
  await go(page, 'meals');
  assert.deepEqual(await mealNames(page), before);
  await page.locator('.meal.eaten').click();
  await page.getByRole('button', { name: 'Not eaten after all' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  assert.equal(await page.locator('.meal.eaten').count(), 0);
  await done();
});

test('every planning mode gives a complete, adequate week', async () => {
  const { page, done } = await visit(url);
  await page.getByRole('button', { name: 'Skip the plan for now' }).click();
  await page.locator('main.budget').waitFor();
  assert.ok(await page.getByText('Start with a meal plan').isVisible());
  await go(page, 'meals');
  for (const mode of ['Economy', 'Premium', 'Use what we have', 'Balanced']) {
    await page.getByRole('radio', { name: mode, exact: true }).check();
    await page.getByRole('button', { name: /(Plan|Redo) only this week/ }).click();
    await page.locator('.meal:not(.open)').nth(27).waitFor({ timeout: 40_000 });
    await idle(page);
    assert.equal(await page.getByText('Meets all 12 essential targets').count(), 3, mode);
  }
  assert.equal((await saved(page)).days.length, 7);
  await done();
});
