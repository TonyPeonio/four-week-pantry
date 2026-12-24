import { describe, expect, it } from 'vitest';
import { addDays, dayNumber, daysBetween, fromDayNumber, isISODate, localToday, weekOf, weekRange, weekday } from '../src/domain/dates.ts';
import { DEFAULT_MEMBERS } from '../src/domain/defaults.ts';
import { N, calorieNeed, nutrientsOf, portionFor, proteinNeed, targetsFor } from '../src/domain/nutrition.ts';
import type { Member } from '../src/domain/types.ts';

describe('dates', () => {
  it('knows the day of the week', () => {
    expect(weekday('1970-01-01')).toBe(4);
    expect(weekday('2026-12-24')).toBe(4);
    expect(weekday('2027-01-03')).toBe(0);
    expect(weekday('1969-12-31')).toBe(3);
  });

  it('starts weeks on whichever day the household chose', () => {
    expect(weekOf('2026-12-24', 0)).toBe('2026-12-20');
    expect(weekOf('2026-12-24', 4)).toBe('2026-12-24');
    expect(weekOf('2026-12-24', 5)).toBe('2026-12-18');
    for (let start = 0; start < 7; start++) {
      for (let d = 0; d < 7; d++) {
        const week = weekOf(addDays('2026-12-24', d), start);
        expect(weekday(week)).toBe(start);
        expect(daysBetween(week, addDays('2026-12-24', d))).toBeGreaterThanOrEqual(0);
        expect(daysBetween(week, addDays('2026-12-24', d))).toBeLessThan(7);
      }
    }
  });

  it('crosses months, years, leap days and clock changes without slipping', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2027-03-10', '2027-03-17')).toBe(7);
    for (let n = 20_000; n < 21_000; n++) expect(dayNumber(fromDayNumber(n))).toBe(n);
  });

  it('rejects dates that do not exist', () => {
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-2-3')).toBe(false);
    expect(isISODate('2028-02-29')).toBe(true);
  });

  it('uses the local calendar day', () => {
    expect(localToday(new Date(2026, 11, 24, 23, 59))).toBe('2026-12-24');
    expect(localToday(new Date(2026, 11, 25, 0, 0))).toBe('2026-12-25');
  });

  it('writes week ranges', () => {
    expect(weekRange('2026-12-20')).toBe('Dec 20–26');
    expect(weekRange('2026-12-27')).toBe('Dec 27–Jan 2');
  });
});

const adult: Member = { id: 'a', name: 'A', sex: 'male', age: 40, heightCm: 180, weightKg: 80, activity: 'moderate', goal: 'maintain' };

describe('individual targets', () => {
  it('uses the Mifflin-St Jeor equation for adults', () => {
    // 10×80 + 6.25×180 − 5×40 + 5 = 1730, × 1.6 = 2768
    expect(calorieNeed(adult)).toBe(2770);
    expect(calorieNeed({ ...adult, sex: 'female' })).toBe(2500);
  });

  it('uses the EER equations for children', () => {
    // 135.3 − 30.8×12 + 1.16×(10×43 + 934×1.51) + 25 = 1925.5
    expect(calorieNeed(DEFAULT_MEMBERS[2]!)).toBe(1930);
    // 88.5 − 61.9×6 + 1.13×(26.7×21 + 903×1.16) + 20 = 1554.4
    expect(calorieNeed({ ...adult, age: 6, heightCm: 116, weightKg: 21, activity: 'light' })).toBe(1550);
  });

  it('does not put children on a diet', () => {
    const child: Member = { ...adult, age: 10, heightCm: 140, weightKg: 34 };
    expect(calorieNeed({ ...child, goal: 'lose' })).toBe(calorieNeed(child));
  });

  it('limits how far weight loss can cut an adult’s calories', () => {
    const small: Member = { ...adult, sex: 'female', age: 70, heightCm: 150, weightKg: 45, activity: 'low', goal: 'lose' };
    expect(calorieNeed(small)).toBe(1200);
  });

  it('respects a target set by hand', () => {
    expect(calorieNeed({ ...adult, kcalOverride: 2100 })).toBe(2100);
    expect(proteinNeed({ ...adult, proteinOverride: 140 })).toBe(140);
  });

  it('gives each age and sex its own nutrient targets', () => {
    const iron = (m: Member) => targetsFor(m).floor[N.iron];
    expect(iron({ ...adult, sex: 'female' })).toBe(18);
    expect(iron({ ...adult, sex: 'female', age: 55 })).toBe(8);
    expect(iron(adult)).toBe(8);
    expect(targetsFor({ ...adult, age: 12 }).floor[N.calcium]).toBe(1300);
    expect(targetsFor({ ...adult, age: 5 }).sodiumLimit).toBe(1500);
  });

  it('sizes portions so everyone gets their own share of calories', () => {
    for (const m of DEFAULT_MEMBERS) {
      const portion = portionFor(m, 'dinner', 700);
      expect(Math.abs(portion * 700 - calorieNeed(m) * 0.35)).toBeLessThan(700 * 0.026);
    }
    expect(portionFor(DEFAULT_MEMBERS[0]!, 'dinner', 700)).toBeGreaterThan(portionFor(DEFAULT_MEMBERS[2]!, 'dinner', 700));
  });

  it('discounts vitamins lost in cooking', () => {
    const items = [{ id: 'fz_broccoli', grams: 100 }];
    expect(nutrientsOf(items, true)[N.vitC]!).toBeCloseTo(nutrientsOf(items, false)[N.vitC]! * 0.7, 6);
    expect(nutrientsOf(items, true)[N.kcal]).toBe(nutrientsOf(items, false)[N.kcal]);
  });
});
