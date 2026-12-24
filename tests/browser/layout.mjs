import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { go, openDemo, start, stop, visit } from './site.mjs';

const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
let url;
before(async () => { url = await start(); });
after(stop);
export { test };
export const visitSite = () => visit(url);

/** Accessibility rules, plus nothing wider than the screen. */
async function check(page, where) {
  const found = await page.evaluate(async () => {
    const { violations } = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] });
    const wide = document.documentElement.clientWidth;
    const outside = [...document.querySelectorAll('main *, dialog *')].filter((e) => {
      const box = e.getBoundingClientRect();
      return box.width > 1 && (box.right > wide + 1 || box.left < -1) && !e.closest('.scroll, .sr');
    });
    return {
      violations: violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.failureSummary?.split('\n')[1]?.trim() ?? ''}`).join(' | ')}`),
      outside: outside.slice(0, 3).map((e) => `${e.tagName}.${e.className} ${e.textContent.slice(0, 40)}`),
      scrolls: document.documentElement.scrollWidth - wide,
    };
  });
  assert.deepEqual(found, { violations: [], outside: [], scrolls: 0 }, where);
}

const PAGES = [
  'budget', 'meals', 'meals?week=2026-12-10', 'shopping', 'shopping?week=2026-12-31', 'pantry', 'receipts', 'settings', 'settings?tab=household',
  'settings?tab=food', 'settings?tab=storage', 'settings?tab=prices', 'settings?tab=recipes', 'settings?tab=data',
];

/** Opens every page and dialog once and checks each. */
export function checkLayout(name, options) {
  test(`every page is accessible and fits: ${name}`, async () => {
    // axe is added by the test itself, so the page's own script rule is set aside here. The other tests keep it.
    const { page, done } = await visit(url, { bypassCSP: true, ...options });
    await page.evaluate(axe);
    await check(page, 'welcome');
    await openDemo(page);
    for (const hash of PAGES) {
      await go(page, hash);
      for (const summary of await page.locator('main details:not([open]) > summary').all()) if (await summary.isVisible()) await summary.click();
      await check(page, hash);
    }
    await go(page, 'meals');
    await page.locator('.day.today .meal').nth(2).click();
    await check(page, 'meal');
    await page.getByRole('button', { name: 'Swap' }).click();
    await check(page, 'choose a meal');
    await page.getByRole('button', { name: 'Close' }).click();
    await go(page, 'pantry');
    await page.locator('.lots button').first().click();
    await check(page, 'pantry item');
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Add food you have' }).click();
    await page.getByLabel('Food', { exact: true }).selectOption('white_rice');
    await check(page, 'add food');
    await page.getByRole('button', { name: 'Close' }).click();
    await go(page, 'receipts');
    await page.locator('.purchases summary').first().click();
    await page.getByRole('button', { name: 'Correct', exact: true }).first().click();
    await check(page, 'purchase');
    await page.getByRole('button', { name: 'Close' }).click();
    await go(page, 'settings?tab=recipes');
    await page.getByRole('button', { name: 'Add your recipe' }).click();
    await check(page, 'recipe');
    await done();
  });
}
