# How it is built

A static site: React and TypeScript, built with Vite, published on GitHub Pages. There is no backend. All data is kept in the browser with IndexedDB, and the heavy work runs in a web worker so the page stays responsive.

```
src/data      Foods, packages, recipes, and nutrients from USDA
src/domain    All rules and calculations, with no browser code
src/storage   The database and the in-memory store
src/worker    Planning, savings and the demo, off the main thread
src/ui        Pages, dialogs and charts
tests         Unit tests for src/domain and src/storage
tests/browser The built site, used in a real browser
```

## One simulation behind every number

[`stock.ts`](../src/domain/stock.ts) follows a single food through the coming weeks: what is eaten each day, oldest first, what spoils, and what to buy on each trip. The planner, the shopping lists, the budget projection, the bulk checks and the savings ideas all use it, so the figures on different pages always agree.

[`shopping.ts`](../src/domain/shopping.ts) runs it for every food in the plan and turns the result into weekly lists. After that it checks two limits across all foods together: storage space, and the weekly amount when flexible weeks are off. When either is exceeded, stock-up buys are cut back to what the week needs, starting with the ones that take the most space or money.

## The budget

[`budget.ts`](../src/domain/budget.ts) builds each week from two sources that are never mixed:

- **Actual** comes only from confirmed purchases.
- **Projected** comes only from the current plan and what is still missing for it.

A rolling total is always one week plus the three before it. Weeks from before you started are marked as not tracked instead of counted as zero. Household supplies on a receipt are kept but left out of the grocery total.

All money is whole cents.

## The planner

[`planner.ts`](../src/domain/planner.ts) fills every open meal at once. It starts from a reasonable plan and tries many thousands of single changes, keeping those that lower a score made of nutrition gaps, checkout cost, waste, variety, quality and cooking time. The mode sets the balance between the last five. Nutrition gaps weigh far more than money in every mode, so the budget can never win against them.

Portions follow each person's calorie need, so one recipe gives different amounts to different people. Past, eaten, locked and eating-out meals are fixed before the search begins.

The same seed always gives the same plan, which keeps the tests repeatable.

## Bulk decisions

A bulk package is chosen only when all of these hold:

1. It costs less for what will really be eaten, after counting waste and cash tied up in food for later.
2. The household will finish it while it is good, at the rate the plan uses it.
3. The saving is worth having, not just a few cents.
4. It fits in the freezer, fridge or pantry with everything else.
5. The food at home does not already cover the need.

[`bulk.ts`](../src/domain/bulk.ts) explains the decision for each food from the same purchases that are on the list.

## Savings

[`savings.ts`](../src/domain/savings.ts) makes each candidate change on a copy of the plan and runs the full projection again. The saving shown is the difference in the four-week cost. An idea is dropped if any person would lose ground on an essential nutrient they are short of. The nutrition shown is the change in the affected meal itself, because an average over four weeks would hide it.

## Purchases and duplicates

Nothing changes spending or the pantry until a purchase is confirmed. One confirmation then writes the purchase, its pantry items and its prices together.

[`commands.ts`](../src/domain/commands.ts) refuses a purchase when the same photo or receipt number is already recorded. When the contents match, or only the store, day and total do, it asks first, because that can be a real second trip. Correcting a purchase replaces its pantry items instead of adding more, and food that was already eaten stays eaten.

Receipt photos are read on the device with Tesseract. Its files are served from this site, and the photo is never stored or uploaded. Only a fingerprint is kept, to recognize the same photo later.

## Storage

[`db.ts`](../src/storage/db.ts) keeps purchases, pantry items, pantry events, eaten meals and plan days as one row each, and everything else in a small key-value table. Each save is one transaction that writes only what changed and raises a revision number. If another tab saved first, the change is replayed on top of that tab's data, so two open tabs cannot overwrite each other.

[`validate.ts`](../src/domain/validate.ts) checks everything read from the database or a backup file. If saved data cannot be read, the site offers a copy of it before anything else and never deletes it on its own.

## Privacy and safety

The built page carries a content security policy that allows only its own files, so the browser itself blocks requests to other sites. The browser tests fail if any request leaves the site.

## Tests

- `npm test` covers the calculations, all four modes, several kinds of household, duplicate handling, receipts and storage.
- `npm run test:browser` serves the build from a subfolder, as GitHub Pages does, and uses it in a real browser. It covers setup, planning, shopping, receipts including a photo, settings, backup, two tabs, keyboard use, and accessibility rules on every page in light and dark at computer and phone sizes.
- `SITE_URL=https://… npm run test:browser` runs the same checks against a published copy.
