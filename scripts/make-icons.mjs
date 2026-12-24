// Draws the PNG icons from public/icon.svg with an installed Edge or Chrome. Run it again only when the SVG changes.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const svg = await readFile('public/icon.svg', 'utf8');
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
for (const size of [180, 192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}${size === 180 ? 'html{background:#0e6b56}' : ''}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  // Phones round the corners of the home-screen icon themselves, so that one must fill its square.
  await writeFile(`public/icon-${size}.png`, await page.screenshot({ omitBackground: size !== 180 }));
}
await browser.close();
