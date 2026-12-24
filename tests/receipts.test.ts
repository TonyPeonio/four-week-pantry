import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../src/domain/catalog.ts';
import { emptyData } from '../src/domain/defaults.ts';
import { matchFood, matchPackage, parseReceipt, printedSize } from '../src/domain/receipts.ts';
import { TODAY } from './helpers.ts';

const catalog = buildCatalog(emptyData(TODAY));

const WALMART = `
        Walmart
     Save money. Live better.
  ST# 02110 OP# 009041 TE# 41 TR# 01234
GV RUSSET 5LB 078742012345 F     2.47 N
CHKN BRST FAM 078742099999 F    10.12 N
GV BLK BEANS 007874208844 F
  4 AT 1 FOR 0.92                3.68 N
BANANAS 000000004011KF
  2.31 lb. @ 1 lb. /0.54         1.25 N
PAPER TOWELS 003700012345        8.97 X
      SUBTOTAL     26.49
      TAX 1  8.250 %   0.74
      TOTAL     27.23
      VISA TEND   27.23
TC# 1234 5678 9012 3456 7890
12/19/26   17:42:10
`;

const COSTCO = `
COSTCO WHOLESALE
Member 111890000000
E 1068083 KS GRK YOGURT 6.99
2 @ 4.42
E 1234 KS EGGS 24CT 8.84
E 96716 ATL SALMON 33.99
0000361234 /96716 4.00-
SUBTOTAL 45.82
TAX 0.00
**** TOTAL 45.82
12/20/2026 11:05
`;

describe('reading a Walmart receipt', () => {
  const r = parseReceipt(WALMART, catalog);

  it('finds the store, date, receipt number, tax and total', () => {
    expect(r).toMatchObject({ store: 'walmart', date: '2026-12-19', receiptNumber: '12345678901234567890', taxCents: 74, printedTotalCents: 2723, discountCents: 0 });
  });

  it('reads every item once, with amounts from the line below when that is where they are', () => {
    expect(r.lines.map((l) => [l.ingredientId, l.quantity, l.cents])).toEqual([
      ['potatoes', 1, 247], ['chicken_breast', 1, 1012], ['black_beans', 4, 368], ['bananas', 1, 125], [null, 1, 897],
    ]);
    expect(r.lines.reduce((s, l) => s + l.cents, 0) + r.taxCents).toBe(r.printedTotalCents);
  });

  it('suggests a package by price and a weight when one is printed', () => {
    expect(r.lines[0]!.packageId).toBe('potatoes-w0');
    expect(r.lines[2]).toMatchObject({ packageId: 'black_beans-w0', grams: 1700 });
    expect(r.lines[3]!.grams).toBe(1048);
  });
});

describe('reading a Costco receipt', () => {
  const r = parseReceipt(COSTCO, catalog);

  it('handles quantities printed above the item and instant savings', () => {
    expect(r).toMatchObject({ store: 'costco', date: '2026-12-20', discountCents: 400, printedTotalCents: 4582 });
    expect(r.lines.map((l) => [l.ingredientId, l.quantity, l.cents])).toEqual([['greek_yogurt', 1, 699], ['eggs', 2, 884], ['salmon', 1, 3399]]);
    expect(r.lines.reduce((s, l) => s + l.cents, 0) - r.discountCents).toBe(r.printedTotalCents);
  });

  it('never reads the member number as an item', () => {
    expect(r.lines.some((l) => /member/i.test(l.text))).toBe(false);
  });
});

describe('matching foods', () => {
  it('prefers the more specific food', () => {
    expect(matchFood('GV PEANUT BUTTER 40OZ')).toBe('peanut_butter');
    expect(matchFood('SWEET POTATOES 3LB')).toBe('sweet_potatoes');
    expect(matchFood('GRN BEANS FZ')).toBe('fz_green_beans');
    expect(matchFood('CRUSHED TOMATOES')).toBe('crushed_tomatoes');
    expect(matchFood('FROZEN BLUEBERRIES')).toBe('fz_blueberries');
    expect(matchFood('CHICKEN BROTH')).toBe('broth');
    expect(matchFood('BRN RICE 5LB')).toBe('brown_rice');
  });

  it('keeps household supplies apart from food', () => {
    const { lines } = parseReceipt('PAPER TOWELS 6.98\nLEMON DISH SOAP 2.47\nCAT FOOD CHICKEN 11.20\nBANANAS 1.65', catalog);
    expect(lines.map((l) => [l.nonfood, l.ingredientId])).toEqual([[true, null], [true, null], [true, null], [false, 'bananas']]);
  });

  it('leaves unknown things for the household to name', () => {
    expect(matchFood('SHAMPOO 12OZ')).toBeNull();
    expect(matchFood('')).toBeNull();
  });

  it('reads sizes printed with the name and trusts them over the price', () => {
    const size = (id: string, label: string) => Math.round(printedSize(catalog, id, label) ?? 0);
    expect(size('eggs', 'GV LARGE EGGS 18CT')).toBe(900);
    expect(size('eggs', 'KS EGGS 5 DOZEN')).toBe(3000);
    expect(size('white_rice', 'GV WHITE RICE 5LB')).toBe(2268);
    expect(size('milk', 'GV 2% MILK 1 GAL')).toBe(3899);
    expect(size('soy_sauce', 'SOY SAUCE 15 FL OZ')).toBe(510);
    // A count means nothing for food that is not sold by the piece, and 100% is not a size.
    expect(size('white_rice', 'RICE 4CT')).toBe(0);
    expect(size('ww_bread', '100% WHEAT BREAD')).toBe(0);

    const [eggs, rice, odd] = parseReceipt('WALMART\nEGGS 18CT 4.12\nWHITE RICE 5LB 6.49\nWHITE RICE 3LB 2.99', catalog).lines;
    expect([eggs!.grams, catalog.packages.get(eggs!.packageId!)?.label]).toEqual([900, '18 count']);
    expect(catalog.packages.get(rice!.packageId!)?.grams).toBeCloseTo(2268, -1);
    // No listed package is 3 lb, so the size is kept and the package left open.
    expect([odd!.packageId, odd!.grams]).toEqual([null, 1361]);
  });

  it('does not guess a package when the price is far off', () => {
    expect(matchPackage(catalog, 'salmon', 'walmart', 5000, 1)).toBeNull();
    expect(matchPackage(catalog, 'salmon', 'walmart', 1298, 1)!.id).toBe('salmon-w0');
  });
});

describe('messy input', () => {
  it('copes with empty, broken and hostile text', () => {
    expect(parseReceipt('', catalog).lines).toEqual([]);
    expect(parseReceipt('\n\n$$$\n....\n12.34\n', catalog).lines).toEqual([]);
    const odd = parseReceipt('<img src=x onerror=alert(1)> 3.99\nTotal 99/99/9999', catalog);
    expect(odd.date).toBeNull();
    expect(odd.lines).toHaveLength(1);
    expect(parseReceipt(`${'A'.repeat(50_000)} 1.00`, catalog).lines).toHaveLength(1);
  });
});
