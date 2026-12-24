import assert from 'node:assert/strict';
import { checkLayout, test, visitSite } from './layout.mjs';
import { openDemo } from './site.mjs';

checkLayout('computer, light', { colorScheme: 'light' });
checkLayout('computer, dark', { colorScheme: 'dark' });

test('the site works from the keyboard and moves focus sensibly', async () => {
  const { page, done } = await visitSite();
  await openDemo(page);
  await page.keyboard.press('Tab');
  await page.locator('.rail a').nth(1).focus();
  await page.keyboard.press('Enter');
  await page.locator('main.meals').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Meals');
  const meal = page.locator('.day.today .meal').nth(2);
  await meal.focus();
  await page.keyboard.press('Enter');
  await page.locator('dialog[open]').waitFor();
  assert.ok(await page.evaluate(() => document.querySelector('dialog').contains(document.activeElement)));
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({ state: 'detached' });
  assert.ok(await meal.evaluate((e) => e === document.activeElement), 'focus returns to the meal');
  assert.equal(await page.title(), 'Meals · Four-Week Pantry');
  await done();
});
