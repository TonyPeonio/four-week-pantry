// Serves the built site from a subfolder, as GitHub Pages does, and opens it in a real browser.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));
const FOLDER = '/four-week-pantry/';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.gz': 'application/gzip', '.webmanifest': 'application/manifest+json', '.md': 'text/markdown', '.json': 'application/json',
};
/** A Thursday. Weeks start on it, because onboarding uses today as the shopping day. */
export const TODAY = '2026-12-24';

let server;
let browser;
/** SITE_URL runs the same tests against the published site. */
export async function start() {
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
  if (process.env.SITE_URL) return process.env.SITE_URL;
  server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (!path.startsWith(FOLDER)) return response.writeHead(404).end();
    const file = normalize(join(DIST, path.slice(FOLDER.length) || 'index.html'));
    try {
      const body = file.startsWith(normalize(DIST)) ? await readFile(file) : null;
      response.writeHead(body ? 200 : 403, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body ?? '');
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${server.address().port}${FOLDER}`;
}

export async function stop() {
  await browser?.close();
  server?.close();
}

/** Opens a clean browser profile. Any error, blocked file or request to another site fails the test when it is closed. */
export async function visit(url, { hash = '', today = TODAY, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', acceptDownloads: true, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.clock.setFixedTime(new Date(`${today}T10:00:00`));
  const trouble = [];
  context.on('weberror', (e) => trouble.push(`error: ${e.error().stack ?? e.error()}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && trouble.push(`console ${m.type()}: ${m.text()}`));
  context.on('requestfailed', (r) => r.failure()?.errorText !== 'net::ERR_ABORTED' && trouble.push(`failed: ${r.url()}`));
  context.on('response', (r) => r.status() >= 400 && trouble.push(`${r.status()}: ${r.url()}`));
  context.on('request', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(url).origin) trouble.push(`left the site: ${r.url()}`);
  });
  await page.goto(url + hash);
  return { page, context, trouble, done: async () => { await context.close(); assert.deepEqual(trouble, []); } };
}

export const go = async (page, hash) => {
  await page.evaluate((h) => { location.hash = `#/${h}`; }, hash);
  const name = hash.split('?')[0];
  await page.locator(`main.${name}`).waitFor();
};

export async function openDemo(page) {
  await page.getByRole('button', { name: 'Look around with a demo household' }).click();
  await page.locator('.hero').waitFor();
}

/** Sets up a household with the defaults and a four-week plan. */
export async function setUp(page) {
  await page.getByRole('button', { name: 'Plan our first four weeks' }).click();
  await page.locator('.meal:not(.open)').nth(27).waitFor({ timeout: 40_000 });
  await idle(page);
}

export const idle = (page) => page.locator('.spinner').first().waitFor({ state: 'detached', timeout: 40_000 });

export const mealNames = (page) => page.locator('.meal-name').allTextContents();
export const cents = (text) => Math.round(Number(/\$([\d,]+(?:\.\d+)?)/.exec(text)[1].replaceAll(',', '')) * 100);
/** Everything saved in this browser, read straight from its database. */
export const saved = async (page) => {
  await page.waitForTimeout(400);
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('four-week-pantry');
    open.onerror = () => reject(open.error);
    open.onsuccess = async () => {
      const db = open.result;
      const out = {};
      for (const name of db.objectStoreNames) {
        const table = db.transaction(name).objectStore(name);
        const [values, keys] = await Promise.all([table.getAll(), table.getAllKeys()].map((r) => new Promise((done) => { r.onsuccess = () => done(r.result); })));
        out[name] = name === 'kv' ? Object.fromEntries(keys.map((k, i) => [k, values[i]])) : values;
      }
      db.close();
      resolve(out);
    };
  }));
};
