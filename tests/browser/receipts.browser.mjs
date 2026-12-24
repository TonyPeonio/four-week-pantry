import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { go, saved, start, stop, visit } from './site.mjs';

let url;
before(async () => { url = await start(); });
after(stop);

const begin = async (page) => {
  await page.getByRole('button', { name: 'Skip the plan for now' }).click();
  await page.locator('main.budget').waitFor();
  await go(page, 'receipts');
};
const confirm = (page) => page.getByRole('button', { name: 'Confirm purchase' }).click();
const closed = (page) => page.locator('dialog').waitFor({ state: 'detached' });

const TEXT = `WALMART SUPERCENTER
12/22/2026 17:42
GV WHITE RICE 5LB        3.37
BANANAS                  1.65
GV LARGE EGGS 18CT       4.12
PAPER TOWELS             6.98
SUBTOTAL                16.12
TAX                      0.56
TOTAL                   16.68
TC# 4821 7730 1123 9981`;

test('typed purchases are checked, saved once, corrected and deleted', async () => {
  const { page, done } = await visit(url);
  await begin(page);
  const type = async () => {
    await page.getByRole('button', { name: /Type it in/ }).click();
    await page.getByLabel('Food').selectOption({ label: 'Bananas' });
    assert.equal(await page.getByLabel('Item 1', { exact: true }).inputValue(), 'Bananas');
    await page.getByLabel('Quantity').fill('2');
    await page.getByLabel('Price paid').fill('3.10');
  };
  // Mistakes are explained and nothing is saved.
  await page.getByRole('button', { name: /Type it in/ }).click();
  await confirm(page);
  await page.getByText('A few things to fix first').waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.equal((await saved(page)).purchases.length, 0);

  await type();
  await confirm(page);
  await closed(page);
  let data = await saved(page);
  const grams = data.lots[0].grams;
  assert.deepEqual([data.purchases.length, data.lots.length], [1, 1]);

  // The same purchase again is stopped.
  await type();
  await confirm(page);
  await page.getByText(/already recorded/).waitFor();
  data = await saved(page);
  assert.deepEqual([data.purchases.length, data.lots.length], [1, 1]);
  await page.getByRole('button', { name: 'Cancel' }).click();

  // Correcting replaces the purchase and its food instead of adding to them.
  await page.locator('.purchases summary').click();
  await page.getByRole('button', { name: 'Correct', exact: true }).click();
  await page.getByLabel('Quantity').fill('1');
  await page.getByLabel('Price paid').fill('1.55');
  await page.getByRole('button', { name: 'Save correction' }).click();
  await closed(page);
  data = await saved(page);
  assert.deepEqual([data.purchases.length, data.lots.length, data.purchases[0].lines[0].cents], [1, 1, 155]);
  assert.ok(Math.abs(data.lots[0].grams - grams / 2) < 1);

  if (!(await page.getByRole('button', { name: 'Delete', exact: true }).isVisible())) await page.locator('.purchases summary').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete purchase' }).click();
  await page.getByText('No purchases yet').waitFor();
  data = await saved(page);
  assert.deepEqual([data.purchases.length, data.lots.filter((l) => l.grams > 0).length], [0, 0]);
  await done();
});

test('pasted receipts need checking first and are recognized the second time', async () => {
  const { page, done } = await visit(url);
  await begin(page);
  const paste = async (text) => {
    await page.getByRole('button', { name: /Paste receipt text/ }).click();
    await page.getByRole('textbox', { name: 'Receipt text' }).fill(text);
    await page.getByRole('button', { name: 'Read the text' }).click();
  };
  await paste('nothing useful here');
  await page.getByText(/No lines with a name and a price/).waitFor();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await paste(TEXT);
  assert.equal(await page.getByLabel('Store').inputValue(), 'walmart');
  assert.equal(await page.getByLabel('Date').inputValue(), '2026-12-22');
  assert.equal(await page.locator('.line-items > li').count(), 4);
  assert.deepEqual(await page.getByLabel('Food').evaluateAll((s) => s.map((x) => x.value)), ['white_rice', 'bananas', 'eggs', 'nonfood']);
  assert.equal(await page.getByLabel('Total size').nth(2).inputValue(), '18', '18CT is read as 18 eggs');
  assert.ok(await page.getByText('The items add up to the total printed on the receipt, $16.68.').isVisible());
  assert.ok(await page.getByRole('button', { name: 'Confirm purchase' }).isDisabled(), 'must be checked first');
  await page.getByLabel('I checked the items, quantities and prices').check();
  await confirm(page);
  await closed(page);
  const data = await saved(page);
  assert.equal(data.purchases[0].lines.length, 4);
  assert.equal(data.lots.length, 3, 'paper towels are not food');
  // Household supplies stay out of the grocery total.
  await page.locator('.purchases summary').click();
  assert.ok(await page.getByText(/Household supplies are left out/).isVisible());

  await paste(TEXT);
  await page.getByLabel('I checked the items, quantities and prices').check();
  await confirm(page);
  await page.getByText('A receipt with this number has already been recorded.').waitFor();
  const again = await saved(page);
  assert.deepEqual([again.purchases.length, again.lots.length], [1, 3]);
  await done();
});

test('a receipt photo is read on the device, and the same photo is refused', async () => {
  const { page, context, done } = await visit(url);
  // A made-up receipt, drawn on paper-colored background and slightly faded.
  const paper = await context.newPage();
  await paper.setViewportSize({ width: 620, height: 760 });
  await paper.setContent(`<body style="margin:0;background:#e9e4d8"><pre style="margin:0;padding:40px;color:#3a3a3a;font:600 23px/1.75 'Courier New',monospace">${TEXT}</pre></body>`);
  const photo = { name: 'receipt.png', mimeType: 'image/png', buffer: await paper.screenshot() };
  await paper.close();

  await begin(page);
  await page.getByLabel('Receipt photo').setInputFiles(photo);
  await page.getByText('This is a first guess').waitFor({ timeout: 60_000 });
  assert.equal((await saved(page)).purchases.length, 0, 'reading a photo saves nothing');
  const names = await page.getByLabel(/^Item \d+$/).evaluateAll((x) => x.map((i) => i.value.toUpperCase()));
  assert.ok(names.some((n) => n.includes('RICE')) && names.some((n) => n.includes('BANANAS')), names.join(' | '));
  assert.ok(await page.getByText('The items add up to the total printed on the receipt, $16.68.').isVisible());
  await page.getByLabel('I checked the items, quantities and prices').check();
  await confirm(page);
  await closed(page);
  const data = await saved(page);
  assert.equal(data.purchases[0].source, 'photo');
  assert.equal(data.purchases[0].photoHash.length, 64);

  await page.getByLabel('Receipt photo').setInputFiles(photo);
  await page.getByText(/This photo is already recorded/).waitFor();
  assert.equal(await page.locator('dialog').count(), 0);

  await page.getByLabel('Receipt photo').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await page.getByText(/could not be opened as a picture/).waitFor();
  assert.equal((await saved(page)).purchases.length, 1);
  await done();
});
