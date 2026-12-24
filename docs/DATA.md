# Where the numbers come from

The site ships with 96 foods, 177 packages and 64 recipes. All of it can be adjusted in Settings.

## Prices

**Starting prices are estimates from December 2026, not live prices.** Neither Costco nor Walmart publishes a price feed, and prices differ by store and region. Each price is replaced by what you really paid as soon as you confirm a purchase, or you can type your own under Settings, Prices.

19 of the 177 packages were compared with published store checks and are labeled "Estimate, checked against published prices". The others are general estimates, set to be in line with those checks and with national averages.

Published checks and averages used:

- Costco: [Costco Guides, meat prices](https://costcoguides.com/costco-meat-prices/), [Beyond Forest, meat price list](https://www.beyondforest.org/post/costco-meat-prices-list-2025), [Mojo Sales, pantry staples](https://www.mojosalesandbranding.com/post/costco-pantry-staples-guide-2026-rice-olive-oil-pasta-sauces-kitchen-needs) and [high-protein foods](https://www.mojosalesandbranding.com/post/costco-high-protein-foods-guide-2026), [Costco Drops, Kirkland changes](https://costcodrops.com/blog/kirkland-signature-price-changes-2026), [Minimalist Focus, Kirkland price drops](https://minimalistfocus.com/costco-kirkland-product-price-drops/), [Fractional Brand Managers, pantry staples](https://www.fractionalbrandmanagers.com/post/costco-pantry-staples-guide-2026-well-stocked-kitchen-warehouse-pricing), [Beef Steak Veg, high-protein foods](https://beefsteakveg.com/best-high-protein-foods-at-costco/)
- Walmart: [MindyCart, grocery list](https://mindycart.com/walmart-grocery-list), [GroceryBudget, price list](https://grocerybudget.app/blog/walmart-grocery-price-list-2026), [Beef Steak Veg, high-protein foods](https://beefsteakveg.com/best-high-protein-foods-at-walmart/), [The Side Hustler, grocery bill](https://thesidehustler.blog/how-to-cut-your-grocery-bill/)
- Both: [Tasting Table, essentials at four stores](https://www.tastingtable.com/2189351/price-grocery-essentials-2026-aldi-costco-trader-joes-walmart/)
- National averages from the Bureau of Labor Statistics, as reported by [CrumbCounts](https://crumbcounts.com/prices/), [Mami's Budget](https://mamisbudget.com/blog/grocery-prices-november-2026/) and [Craft Your Happy Place](https://craftyourhappyplace.com/grocery-staples-costing-more-bls-data/)

Not included in any total: the Costco membership fee, delivery fees, tips, and store sales. Sales tax on groceries starts at 0% and can be set in Settings.

## Nutrition

Nutrients per 100 g come from [USDA FoodData Central](https://fdc.nal.usda.gov/), SR Legacy, which is in the public domain. `scripts/fetch-nutrition.mjs` rebuilds the file.

Cooked meals are credited with less than the raw ingredients contain, to be cautious: for example 70% of vitamin C and 75% of folate.

**Targets for each person**

- Calories: the Mifflin-St Jeor equation for adults, and the National Academies' Estimated Energy Requirement equations for children, both with an activity factor. Weight goals change adult needs by 300 to 400 calories, never below 1,500 for men or 1,200 for women.
- Protein: 1.2 g per kg of body weight for adults, above the 0.8 g minimum. Children use the recommended allowance for their age. Above a BMI of 27, extra weight does not raise the target.
- Everything else: the [Dietary Reference Intakes](https://www.ncbi.nlm.nih.gov/books/NBK545442/) of the National Academies, by age and sex.

You can set your own calorie and protein targets for anyone.

**Twelve nutrients every plan must reach**, as a daily average over each week: calories (within 3%), protein, fiber, calcium, iron, potassium, magnesium, zinc, vitamin A, vitamin C, folate and vitamin B12.

**Vitamin D is shown but not promised.** Food alone rarely reaches the recommended amount. Sodium and saturated fat are shown when they pass the advised limits.

The site does not cover babies under one, pregnancy, breastfeeding or medical diets.

## Storage times

Use-by dates follow [USDA FoodKeeper](https://www.foodsafety.gov/keep-food-safe/foodkeeper-app) guidance for a fridge, freezer or cupboard. Frozen times are for good quality, since frozen food stays safe longer. Use the date on the package when there is one, and throw food out when in doubt.

Space in the fridge, freezer and pantry is estimated from typical litres per kilogram for each kind of food.

## What "projected" means

A projection assumes that the plan is eaten as written, prices stay as they are, and food is used oldest first. Real weeks differ. That is why actual spending comes only from purchases you confirm.

## The demo

The demo household and its receipts are made up. They are produced by running the real planner and shopping lists over four weeks, with prices nudged a few percent.

## Software used

React (MIT), Tesseract.js and its English data (Apache 2.0, MIT) for reading photos on your device, and the Figtree and Bricolage Grotesque fonts (SIL Open Font License).
