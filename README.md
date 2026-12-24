# Four-Week Pantry

A grocery budget, meal planner and pantry tracker that looks at four weeks at a time instead of one receipt.

**Open it: https://tonypeonio.github.io/four-week-pantry/**

It runs entirely in your browser. There is no account and no server, and nothing you enter leaves your device.

## What it does

- **Rolling four-week budget.** The total always covers this week and the three before it, and never resets with the calendar month. A week may go over your usual amount when a bulk buy lowers the four-week cost.
- **Meal plans for one week or four.** Portions, calories and nutrient targets are worked out for each person. You can redo a single week, swap or lock a meal, or mark one as eating out. Locked, eaten and past meals are never changed.
- **Shopping lists by trip.** Major Costco restocks, weekly fresh foods, Walmart fill-ins, and optional things to buy only on sale. Food you already have is left off.
- **Bulk buying with reasons.** A lower price per pound is never enough. Each food is checked against how fast you eat it, how long it keeps, what you have, and your storage space.
- **Actual and projected money kept apart.** Solid means recorded, hatched means estimated, everywhere.
- **Ways to spend less.** Each idea is tried on your real plan. It shows the exact saving and what changes nutritionally, and is dropped if anyone would fall short on an essential nutrient.
- **Receipts.** Type them in, paste the text, or read a photo on your device. Nothing counts until you check and confirm it. A photo or receipt number already on record is refused, and a purchase that looks the same as another one asks first.

## Starting values

These are defaults, and all of them can be changed in the site.

| Setting | Default |
| --- | --- |
| Household | 3 people |
| Usual week | $225–$250 |
| Four-week target | $900 |
| Four-week upper limit | $1,000 |
| Year | $11,700–$13,000 |
| Stores | Costco every other week, Walmart weekly |
| Flexible weeks | On |
| Planning mode | Balanced |

If your food needs cost more than the budget, the site says so and explains why. It never cuts meals below anyone's nutrition targets to fit.

## The four modes

| Mode | What it does |
| --- | --- |
| Economy | Finds the lowest cost that still meets everyone's targets. Repeats meals more often. |
| Balanced | Uses the budget well: variety, quality and cooking time within the four-week target. |
| Premium | Prefers fresh, organic and higher-quality packages, with more variety. |
| Use what we have | Plans around your pantry, fridge and freezer first and buys little. |

## Things to know

- **Prices are estimates until you replace them.** Neither store publishes live prices, so the site starts from December 2026 estimates. Every purchase you confirm updates the prices it uses. It cannot see sales or stock.
- **Your data lives in one browser.** It does not sync. Clearing the browser's site data deletes it, so save a backup file now and then in Settings, under Your data. The same file moves everything to another device.
- **It is a planning tool, not medical advice.** For a medical diet, pregnancy or an allergy, check with your clinician and read every label.

## Working on it

You need Node 22.18 or newer.

```sh
npm install
npm run dev            # http://localhost:5190
npm test               # rules and calculations
npm run build          # type check and production build
npm run test:browser   # the built site in a real browser (Edge; set BROWSER_CHANNEL=chrome for Chrome)
```

Every push to `main` runs all of these and publishes the site only if they pass.

- [How it is built](docs/ARCHITECTURE.md)
- [Where the numbers come from](docs/DATA.md)
