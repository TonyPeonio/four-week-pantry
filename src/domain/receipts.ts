import { LIQUID } from '../data/ingredients.ts';
import type { Catalog, PricedPackage } from './catalog.ts';
import { isISODate } from './dates.ts';
import type { StoreId } from './types.ts';

/**
 * Turns receipt text, typed, pasted or read from a photo, into a first guess at what was bought. It is only ever a
 * draft: every line is shown for checking and nothing is saved until the household confirms.
 */

export interface ParsedLine {
  /** The words as printed. */
  text: string;
  cents: number;
  quantity: number;
  ingredientId: string | null;
  packageId: string | null;
  grams: number;
  /** Looks like household supplies, which are kept out of the grocery budget. */
  nonfood: boolean;
}

export interface ParsedReceipt {
  store: StoreId | null;
  date: string | null;
  receiptNumber: string;
  lines: ParsedLine[];
  taxCents: number;
  discountCents: number;
  /** The total printed on the receipt, for checking against the lines. */
  printedTotalCents: number | null;
}

/** Abbreviations stores print, and the words they stand for. */
const SHORT: Record<string, string> = {
  CHKN: 'CHICKEN', CKN: 'CHICKEN', CHK: 'CHICKEN', CHIX: 'CHICKEN', BRST: 'BREAST', BRSTS: 'BREAST', BREASTS: 'BREAST', THG: 'THIGH', THGH: 'THIGH', THIGHS: 'THIGH',
  GRND: 'GROUND', GRD: 'GROUND', GR: 'GROUND', BF: 'BEEF', TRKY: 'TURKEY', TKY: 'TURKEY', PRK: 'PORK', LN: 'LOIN', SHLDR: 'SHOULDER', BUTT: 'SHOULDER',
  SALM: 'SALMON', SLMN: 'SALMON', SHRMP: 'SHRIMP', EGG: 'EGGS', EGGS: 'EGGS', MLK: 'MILK', YOG: 'YOGURT', YGRT: 'YOGURT', YOGRT: 'YOGURT', GRK: 'GREEK',
  COTT: 'COTTAGE', CTTG: 'COTTAGE', CTG: 'COTTAGE', CHED: 'CHEDDAR', CHDR: 'CHEDDAR', MOZZ: 'MOZZARELLA', MOZ: 'MOZZARELLA', PARM: 'PARMESAN', BTTR: 'BUTTER', BTR: 'BUTTER',
  RCE: 'RICE', BRN: 'BROWN', BRWN: 'BROWN', WHT: 'WHITE', JASM: 'JASMINE', OAT: 'OATS', OATMEAL: 'OATS', SPAG: 'SPAGHETTI', SPAGH: 'SPAGHETTI', PENNE: 'PASTA', SPAGHETTI: 'PASTA', ROTINI: 'PASTA', ZITI: 'PASTA',
  WW: 'WHEAT', WHEAT: 'WHEAT', BRD: 'BREAD', TORT: 'TORTILLA', TORTILLAS: 'TORTILLA', FLR: 'FLOUR', BLK: 'BLACK', BNS: 'BEANS', BEAN: 'BEANS', KDNY: 'KIDNEY',
  GARBANZO: 'CHICKPEAS', GARB: 'CHICKPEAS', CHICKPEA: 'CHICKPEAS', LENTIL: 'LENTILS', PNT: 'PEANUT', PNUT: 'PEANUT', PB: 'PEANUT', ALMOND: 'ALMONDS', ALMND: 'ALMONDS', WALNUT: 'WALNUTS', WLNT: 'WALNUTS',
  BANANA: 'BANANAS', BAN: 'BANANAS', APPLE: 'APPLES', ORANGE: 'ORANGES', GRAPE: 'GRAPES', AVOCADO: 'AVOCADOS', AVO: 'AVOCADOS', SPIN: 'SPINACH', SPNCH: 'SPINACH', ROM: 'ROMAINE', BROC: 'BROCCOLI', BRCCLI: 'BROCCOLI',
  CARROT: 'CARROTS', CRRT: 'CARROTS', CABB: 'CABBAGE', ONION: 'ONIONS', ONIN: 'ONIONS', POTATO: 'POTATOES', POTATOS: 'POTATOES', POT: 'POTATOES', RUSS: 'RUSSET', SWT: 'SWEET', PEPPER: 'PEPPERS', PEPP: 'PEPPERS',
  TOMATO: 'TOMATOES', TOM: 'TOMATOES', TOMS: 'TOMATOES', ROMA: 'TOMATOES', CUKE: 'CUCUMBERS', CUCUMBER: 'CUCUMBERS', MUSH: 'MUSHROOMS', MUSHROOM: 'MUSHROOMS', PEA: 'PEAS', VEG: 'VEGETABLES', VEGETABLE: 'VEGETABLES', VEGGIES: 'VEGETABLES',
  GRN: 'GREEN', BLUEBERRY: 'BLUEBERRIES', BLUEB: 'BLUEBERRIES', BLBRY: 'BLUEBERRIES', STRAWBERRY: 'STRAWBERRIES', STRAWB: 'STRAWBERRIES', STRWB: 'STRAWBERRIES', MANGOS: 'MANGO', MANGOES: 'MANGO',
  FRZ: 'FROZEN', FRZN: 'FROZEN', FZ: 'FROZEN', FZN: 'FROZEN', OLV: 'OLIVE', EVOO: 'OLIVE', CNLA: 'CANOLA', HNY: 'HONEY', MAYONNAISE: 'MAYO', BRTH: 'BROTH', STOCK: 'BROTH', SCE: 'SAUCE', PSTE: 'PASTE', RAISIN: 'RAISINS',
  CINN: 'CINNAMON', CRSHD: 'CRUSHED', CRUSH: 'CRUSHED', DCD: 'DICED', MARINA: 'MARINARA', FLKS: 'FLAKES', QUINO: 'QUINOA', TILAP: 'TILAPIA', TLPIA: 'TILAPIA', EDMAME: 'EDAMAME',
};

/** Words that must all appear for a food to match. More specific sets win. */
const MATCH: [id: string, ...words: string[][]][] = [
  ['chicken_breast', ['CHICKEN', 'BREAST']], ['chicken_thigh', ['CHICKEN', 'THIGH']], ['ground_beef', ['GROUND', 'BEEF']],
  ['ground_turkey', ['GROUND', 'TURKEY']], ['pork_loin', ['PORK', 'LOIN'], ['PORK', 'CHOP'], ['PORK', 'CHOPS']],
  ['pork_shoulder', ['PORK', 'SHOULDER']], ['beef_chuck', ['CHUCK'], ['BEEF', 'STEW'], ['CHUCK', 'ROAST']],
  ['salmon', ['SALMON']], ['salmon_can', ['PINK', 'SALMON'], ['SALMON', 'CAN']], ['tilapia', ['TILAPIA']], ['shrimp', ['SHRIMP']], ['tuna_can', ['TUNA']],
  ['eggs', ['EGGS']], ['milk', ['MILK']], ['soy_milk', ['SOY', 'MILK'], ['SOYMILK']], ['greek_yogurt', ['GREEK', 'YOGURT'], ['YOGURT']],
  ['cottage_cheese', ['COTTAGE']], ['cheddar', ['CHEDDAR']], ['mozzarella', ['MOZZARELLA']], ['parmesan', ['PARMESAN']], ['feta', ['FETA']], ['butter', ['BUTTER']],
  ['white_rice', ['RICE'], ['WHITE', 'RICE'], ['JASMINE', 'RICE']], ['brown_rice', ['BROWN', 'RICE']], ['oats', ['OATS']], ['pasta', ['PASTA']], ['ww_pasta', ['WHEAT', 'PASTA']],
  ['quinoa', ['QUINOA']], ['ww_bread', ['BREAD'], ['WHEAT', 'BREAD']], ['ww_tortilla', ['TORTILLA'], ['WHEAT', 'TORTILLA']], ['corn_tortilla', ['CORN', 'TORTILLA']],
  ['bran_flakes', ['BRAN', 'FLAKES'], ['BRAN']], ['ww_flour', ['FLOUR']], ['popcorn', ['POPCORN']], ['black_beans', ['BLACK', 'BEANS']], ['kidney_beans', ['KIDNEY', 'BEANS'], ['KIDNEY']],
  ['chickpeas', ['CHICKPEAS']], ['lentils', ['LENTILS']], ['tofu', ['TOFU']], ['edamame', ['EDAMAME']], ['hummus', ['HUMMUS']], ['peanut_butter', ['PEANUT', 'BUTTER'], ['PEANUT']],
  ['almonds', ['ALMONDS']], ['walnuts', ['WALNUTS']], ['chia', ['CHIA']], ['bananas', ['BANANAS']], ['apples', ['APPLES']], ['oranges', ['ORANGES']], ['grapes', ['GRAPES']],
  ['blueberries', ['BLUEBERRIES']], ['fz_blueberries', ['FROZEN', 'BLUEBERRIES']], ['fz_strawberries', ['STRAWBERRIES'], ['FROZEN', 'STRAWBERRIES']], ['fz_mango', ['MANGO'], ['FROZEN', 'MANGO']],
  ['avocado', ['AVOCADOS']], ['spinach', ['SPINACH']], ['fz_spinach', ['FROZEN', 'SPINACH']], ['romaine', ['ROMAINE']], ['broccoli', ['BROCCOLI']], ['fz_broccoli', ['FROZEN', 'BROCCOLI']],
  ['carrots', ['CARROTS']], ['cabbage', ['CABBAGE']], ['onions', ['ONIONS']], ['garlic', ['GARLIC']], ['garlic_powder', ['GARLIC', 'POWDER']], ['potatoes', ['POTATOES'], ['RUSSET']],
  ['sweet_potatoes', ['SWEET', 'POTATOES']], ['bell_peppers', ['PEPPERS'], ['BELL', 'PEPPERS']], ['tomatoes', ['TOMATOES']], ['cucumbers', ['CUCUMBERS']], ['mushrooms', ['MUSHROOMS']], ['cilantro', ['CILANTRO']],
  ['fz_peas', ['PEAS'], ['GREEN', 'PEAS']], ['fz_corn', ['CORN']], ['fz_mixed_veg', ['MIXED', 'VEGETABLES'], ['VEGETABLES']], ['fz_green_beans', ['GREEN', 'BEANS']],
  ['crushed_tomatoes', ['CRUSHED', 'TOMATOES']], ['diced_tomatoes', ['DICED', 'TOMATOES']], ['tomato_paste', ['TOMATOES', 'PASTE']], ['marinara', ['MARINARA'], ['PASTA', 'SAUCE']], ['salsa', ['SALSA']],
  ['broth', ['BROTH'], ['CHICKEN', 'BROTH']], ['olive_oil', ['OLIVE', 'OIL'], ['OLIVE']], ['canola_oil', ['CANOLA']], ['soy_sauce', ['SOY', 'SAUCE']], ['honey', ['HONEY']], ['mayo', ['MAYO']],
  ['lemon_juice', ['LEMON', 'JUICE']], ['raisins', ['RAISINS']], ['dark_chocolate', ['DARK', 'CHOCOLATE']], ['chili_powder', ['CHILI', 'POWDER']], ['cumin', ['CUMIN']], ['curry_powder', ['CURRY']],
  ['oregano', ['OREGANO']], ['cinnamon', ['CINNAMON']], ['salt', ['SALT']], ['baking_powder', ['BAKING', 'POWDER']],
];

const SUPPLIES = /\b(TOWELS?|TISSUES?|TOILET|NAPKINS?|DETERGENT|LAUNDRY|DRYER|SOAP|SHAMPOO|CONDITIONER|TOOTH(PASTE|BRUSH)|DEODORANT|TRASH|BLEACH|CLEANER|WIPES|DIAPERS?|FOIL|PLASTIC WRAP|ZIPLOC|BATTER(Y|IES)|BULBS?|LITTER|(DOG|CAT|PET) FOOD)\b/;
const SKIP = /\b(SUB\s?TOTAL|TOTAL|BALANCE|CASH|CHANGE|VISA|MASTER\s?CARD|AMEX|DEBIT|CREDIT|CARD|TEND(ER)?|APPROVED|APPROVAL|AMOUNT|PAYMENT|EFT|ITEMS? SOLD|MEMBER|REF|AUTH|SAVED|SAVINGS|REWARD|YOU PAID)\b/;
const PRICE = /(-?)\$?\s?(\d{1,4})[.,]\s?(\d{2})(\s?-)?(?:\s+[A-Z]{1,2})?\s*$/;

export function words(text: string): string[] {
  return text.toUpperCase().replace(/[^A-Z ]+/g, ' ').split(/\s+/).filter(Boolean).map((w) => SHORT[w] ?? w);
}

/** Best guess at the food a printed line refers to, or null when nothing fits well. */
export function matchFood(text: string): string | null {
  const have = new Set(words(text));
  let best: { id: string; size: number } | null = null;
  for (const [id, ...sets] of MATCH) {
    for (const set of sets) {
      if (set.every((w) => have.has(w)) && (!best || set.length > best.size)) best = { id, size: set.length };
    }
  }
  return best?.id ?? null;
}

/** The package whose price is closest to what was paid, if any is reasonably close. */
export function matchPackage(catalog: Catalog, ingredientId: string, store: StoreId | null, cents: number, quantity: number): PricedPackage | null {
  const packs = (catalog.packsOf.get(ingredientId) ?? []).filter((p) => !store || p.store === store);
  let best: { pack: PricedPackage; gap: number } | null = null;
  for (const pack of packs) {
    const gap = Math.abs(Math.log(cents / quantity / pack.cents));
    if (gap < Math.log(1.35) && (!best || gap < best.gap)) best = { pack, gap };
  }
  return best?.pack ?? null;
}

const WEIGHT: Record<string, number> = { LB: 453.592, LBS: 453.592, OZ: 28.3495, KG: 1000, G: 1 };
const VOLUME_ML: Record<string, number> = { GAL: 3785.4, OZ: 29.5735, L: 1000, ML: 1 };

/** Grams in one package, when its size is printed with the name: "5LB", "18CT", "2.5 DOZ" or "1 GAL". */
export function printedSize(catalog: Catalog, ingredientId: string, label: string): number | null {
  const piece = catalog.ingredients.get(ingredientId)?.piece;
  const density = LIQUID[ingredientId];
  for (const m of label.toUpperCase().matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s?(LBS?|FL ?OZ|OZ|KG|G|GAL|ML|L|CT|COUNT|DOZ(?:EN)?|DZ)\b/g)) {
    const n = Number(m[1]);
    const unit = m[2]!.replace(/FL ?/, '');
    const each = /^(CT|COUNT)$/.test(unit) ? piece?.grams : /^D/.test(unit) ? (piece ? piece.grams * 12 : undefined) : density ? (VOLUME_ML[unit] ?? 0) * density || WEIGHT[unit] : WEIGHT[unit];
    if (each && n > 0) return n * each;
  }
  return null;
}

function readDate(text: string): string | null {
  for (const m of text.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/g)) {
    const iso = `${m[3]!.length === 2 ? `20${m[3]}` : m[3]}-${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
    if (isISODate(iso)) return iso;
  }
  const iso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  return iso && isISODate(iso) ? iso : null;
}

export function parseReceipt(text: string, catalog: Catalog): ParsedReceipt {
  const store: StoreId | null = /COSTCO/i.test(text) ? 'costco' : /WAL[-\s*]?MART/i.test(text) ? 'walmart' : null;
  const receiptNumber = text.match(/\bT[CR]\s?#?\s*((?:\d{4}\s?){3,6})/i)?.[1]?.replace(/\s/g, '') ?? '';
  const lines: ParsedLine[] = [];
  let taxCents = 0;
  let discountCents = 0;
  let printedTotalCents: number | null = null;
  let pendingQuantity = 0;
  let pendingName = '';

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    const upper = line.toUpperCase();
    if (!line) continue;

    // Costco prints "2 @ 6.99" on the line above the item.
    const ahead = upper.match(/^(\d{1,2})\s*@\s*\$?\d+[.,]\d{2}\s*$/);
    if (ahead) {
      pendingQuantity = Number(ahead[1]);
      continue;
    }
    const price = upper.match(PRICE);
    if (!price) {
      if (/[A-Z]{3}/.test(upper) && !SKIP.test(upper) && !/COSTCO|WAL[-\s*]?MART|WHOLESALE|SAVE MONEY|MANAGER|\bST\b.*\bOP\b/.test(upper)) pendingName = line;
      continue;
    }
    const cents = Number(price[2]) * 100 + Number(price[3]);
    const negative = Boolean(price[1] || price[4]);
    const name = line.slice(0, price.index).trim();

    if (/\bTAX\b/i.test(name) && !/SUB/i.test(name)) {
      taxCents += cents;
      continue;
    }
    if (/\bTOTAL\b/i.test(name) && !/SUB\s?TOTAL|TOTAL (NUMBER|ITEMS|TAX|SAV)/i.test(name)) {
      printedTotalCents ??= cents;
      continue;
    }
    if (SKIP.test(name.toUpperCase())) continue;
    if (negative) {
      discountCents += cents;
      continue;
    }
    // Walmart prints "2 AT 1 FOR 1.97   3.94" or "2.31 lb @ 0.54   1.25" under an item that has no price of its own.
    const multi = name.match(/^(\d{1,2})\s+AT\b/i);
    const weighed = name.match(/^(\d+[.,]\d+)\s*LBS?\b/i);
    if ((multi || weighed) && pendingName) {
      addLine(pendingName, cents, multi ? Number(multi[1]) : 1, weighed ? Number(weighed[1]!.replace(',', '.')) * 453.592 : 0);
      pendingName = '';
      continue;
    }
    if (!/[A-Za-z]{2}/.test(name)) continue;
    addLine(name, cents, pendingQuantity || 1, 0);
    pendingQuantity = 0;
    pendingName = '';
  }
  return { store, date: readDate(text), receiptNumber, lines, taxCents, discountCents, printedTotalCents };

  function addLine(rawName: string, cents: number, quantity: number, weightGrams: number) {
    // Drop tax flags and item numbers, keep the words.
    const label = rawName.replace(/^[EFTN]\s+(?=\d)/i, '').replace(/\b\d{5,}\b/g, ' ').replace(/\s+[A-Z]$/, '').replace(/\s+/g, ' ').trim();
    if (!/[A-Za-z]{2}/.test(label)) return;
    const nonfood = SUPPLIES.test(label.toUpperCase());
    const ingredientId = nonfood ? null : matchFood(label);
    let pack = ingredientId && !weightGrams ? matchPackage(catalog, ingredientId, store, cents, quantity) : null;
    // A printed size says more than the price does, because prices change.
    const size = ingredientId && !weightGrams ? printedSize(catalog, ingredientId, label) : null;
    if (size) {
      const fits = (p: PricedPackage) => Math.abs(p.grams / size - 1) < 0.08;
      if (!pack || !fits(pack)) pack = catalog.packsOf.get(ingredientId!)!.find((p) => (!store || p.store === store) && fits(p)) ?? null;
    }
    lines.push({
      text: label, cents, quantity, ingredientId, packageId: pack?.id ?? null,
      grams: weightGrams ? Math.round(weightGrams) : Math.round((pack?.grams ?? size ?? 0) * quantity),
      nonfood,
    });
  }
}
