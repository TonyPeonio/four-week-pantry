import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { cents, go, idle, openDemo, saved, setUp, start, stop, visit } from './site.mjs';

let url;
before(async () => { url = await start(); });
after(stop);

const tags = async (locator) => (await locator.locator('.tag-price').allTextContents()).map((t) => Number(t.replace(/\D/g, '')));
const add = (list) => list.reduce((a, b) => a + b, 0);
const confirm = async (page) => {
  await page.getByRole('button', { name: 'Confirm purchase' }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
};

test('buying from the list turns estimates into spending and stocks the pantry once', async () => {
  const { page, done } = await visit(url);
  await setUp(page);
  await go(page, 'shopping');
  const rows = page.locator('.shelf li');
  const count = await rows.count();
  assert.ok(count > 10);
  for (const text of await rows.locator('.note').allTextContents()) assert.doesNotMatch(text, /(^|and )0 /, 'no amount is rounded away to nothing');
  assert.equal(add(await tags(rows)), add(await tags(page.locator('.trip'))), 'items add up to the store totals');

  // Tick two Walmart items and record only those, correcting the prices.
  const walmart = page.locator('.list.fillin li, .list.fresh li');
  const names = [await walmart.nth(0).locator('strong').textContent(), await walmart.nth(1).locator('strong').textContent()];
  assert.equal(await page.locator('.print-only').isVisible(), false);
  await page.emulateMedia({ media: 'print' });
  assert.ok(await page.locator('.print-only').isVisible(), 'a printed list says which week it is for');
  await page.emulateMedia({ media: 'screen' });
  await walmart.nth(0).getByRole('checkbox').check();
  await walmart.nth(1).getByRole('checkbox').check();
  assert.equal(await page.locator('.ticked').count(), 2);
  await page.getByRole('button', { name: 'Record 2 ticked items' }).click();
  const lines = page.locator('.line-items > li');
  assert.equal(await lines.count(), 2);
  assert.deepEqual([await page.getByLabel('Item 1', { exact: true }).inputValue(), await page.getByLabel('Item 2', { exact: true }).inputValue()].sort(), names.sort());
  await lines.nth(0).getByLabel('Price paid').fill('4.32');
  await lines.nth(1).getByLabel('Price paid').fill('1.18');
  await page.getByLabel('Tax').fill('0.25');
  assert.equal(await page.locator('.foot-total strong').textContent(), '$5.75');
  assert.equal((await saved(page)).purchases.length, 0, 'nothing is saved before confirming');
  await confirm(page);
  assert.equal(await rows.count(), count - 2, 'bought items leave the list');

  const data = await saved(page);
  assert.equal(data.purchases.length, 1);
  assert.equal(data.lots.length, 2);
  assert.equal(data.kv.prices[data.purchases[0].lines[0].packageId].source, 'receipt');
  assert.ok((await page.getByRole('status').allTextContents()).join().includes('$5.75 recorded'));

  // Undo removes the spending and the food together.
  await page.getByRole('button', { name: 'Undo' }).click();
  const undone = await saved(page);
  assert.deepEqual([undone.purchases.length, undone.lots.length], [0, 0]);
  assert.equal(await rows.count(), count);
  // The two ticks came back too, so clear them before buying everything.
  for (const box of await page.locator('.ticked input').all()) await page.locator('.ticked input').first().uncheck();

  // Buy everything on the list, then eat a meal from it.
  let paid = 0;
  for (const store of ['Costco', 'Walmart']) {
    const trip = page.locator('.trip', { hasText: store });
    if (!(await trip.count())) continue;
    await trip.getByRole('button').click();
    paid += cents(await page.locator('.foot-total strong').textContent());
    await confirm(page);
  }
  await page.getByText('You have everything for this week').waitFor();
  await go(page, 'budget');
  assert.ok(Math.abs(cents(await page.locator('.hero-number').textContent()) - paid) <= 50);
  assert.equal(cents(await page.locator('.tape-key strong').last().textContent()), paid);

  const stocked = await saved(page);
  await go(page, 'meals');
  await page.locator('.day.today .meal').nth(2).click();
  assert.equal(await page.locator('.have:not(.yes)').count(), 0, 'everything for dinner is at home');
  await page.getByRole('button', { name: 'Mark as eaten' }).click();
  await page.getByRole('button', { name: 'Mark as eaten' }).click();
  await page.locator('.meal.eaten').waitFor();
  const fed = await saved(page);
  const grams = (d) => d.lots.reduce((sum, l) => sum + l.grams, 0);
  assert.ok(grams(fed) < grams(stocked));
  assert.equal(fed.foodLogs[0].untracked.length, 0);
  assert.ok(add(fed.foodLogs[0].taken.map((t) => t.cents)) > 100, 'the meal has a cost');
  await done();
});

test('Costco weeks, package sizes and stores change the list', async () => {
  const { page, done } = await visit(url);
  await openDemo(page);
  await go(page, 'shopping');
  await page.locator('.weeks a').filter({ hasText: 'Costco restock' }).first().click();
  const smaller = page.getByRole('button', { name: 'Choose a smaller package' });
  const row = page.locator('.shelf li', { has: smaller }).first();
  const food = await row.locator('strong').textContent();
  const pack = await row.locator('.pack').textContent();
  await smaller.first().click();
  await page.locator('.undo', { hasText: 'Smaller package chosen' }).waitFor();
  const now = page.locator('.shelf li').filter({ has: page.getByText(food, { exact: true }) }).first();
  if (await now.count()) assert.notEqual(await now.locator('.pack').textContent(), pack);

  const trip = page.getByRole('switch', { name: 'Costco trip this week' });
  await trip.uncheck();
  assert.equal(await page.locator('.list.costco').count(), 0);
  await trip.check();
  assert.equal(await page.locator('.list.costco').count(), 1);

  await page.getByText(/^See all \d+ checks$/).click();
  const decisions = new Set(await page.locator('.checks td:nth-child(3)').allTextContents());
  assert.ok(decisions.size >= 3, [...decisions].join(', '));

  await go(page, 'settings?tab=food');
  await page.getByRole('switch', { name: 'Shop at Costco' }).uncheck();
  assert.ok(await page.getByRole('switch', { name: 'Shop at Walmart' }).isDisabled(), 'one store must stay on');
  await go(page, 'shopping');
  assert.equal(await page.locator('.list.costco').count(), 0);
  assert.equal(await trip.count(), 0);
  await done();
});

test('the dashboard keeps actual and projected money apart, and a saving lowers the projection', async () => {
  const { page, done } = await visit(url);
  await openDemo(page);
  const data = await saved(page);
  const paid = add(data.purchases.map((p) => add(p.lines.map((l) => l.cents)) + p.taxCents - p.discountCents));
  assert.ok(Math.abs(cents(await page.locator('.hero-number').textContent()) - paid) <= 50);
  assert.equal(add((await page.locator('.tape-key strong').allTextContents()).slice(0, 4).map(cents)), paid);

  // The chart's numbers are reachable by keyboard and as a table.
  await page.locator('.columns a').first().focus();
  assert.ok(await page.locator('.tip').isVisible());
  await page.getByText('Show these numbers as a table').click();
  assert.equal(await page.locator('.columns tbody tr').count(), 7);

  const still = async () => cents(await page.locator('.lines dd').nth(1).textContent());
  const first = await still();
  await page.getByRole('button', { name: 'Look for savings' }).click();
  const ideas = page.locator('.ideas:not(.stale) li');
  await ideas.first().waitFor({ timeout: 40_000 });
  const [saving] = await tags(ideas);
  assert.ok(saving >= 100);
  assert.match(await ideas.first().locator('.note').textContent(), /Per person|Same food/);
  await ideas.first().getByRole('button', { name: 'Make this change' }).click();
  await page.locator('.undo', { hasText: 'Saved about' }).waitFor();
  assert.equal(first - (await still()), saving);
  await idle(page);
  await done();
});
