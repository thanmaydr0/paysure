import { describe, expect, it } from 'vitest';
import {
  formatCurrencyInputDisplay,
  formatDashboardTimestamp,
  formatDate,
  formatDateTime,
  daysUntilIST,
  formatINR,
  formatINRCompact,
  formatMoneyStringsInText,
  formatPercent,
  formatRelativeDays,
  formatMoneyFromMinorUnits,
  moneyToMinorUnits,
  normalizeCurrencyInput,
  todayISTString,
} from './format';

describe('formatINR', () => {
  it('formats Indian lakh amounts with two decimal places', () => {
    expect(formatINR('120000.00')).toBe('₹1,20,000.00');
    expect(formatINR('264000.00')).toBe('₹2,64,000.00');
    expect(formatINR(54000)).toBe('₹54,000.00');
    expect(formatINR('12345678.90')).toBe('₹1,23,45,678.90');
  });

  it('handles negative and nullish values safely', () => {
    expect(formatINR('-12500.50')).toBe('-₹12,500.50');
    expect(formatINR(null)).toBe('—');
    expect(formatINR('')).toBe('—');
    expect(formatINR('invalid')).toBe('—');
  });

  it('hides .00 only when compact KPI flag is enabled', () => {
    expect(formatINR('264000.00', { hideZeroDecimals: true })).toBe('₹2,64,000');
    expect(formatINR('264000.25', { hideZeroDecimals: true })).toBe('₹2,64,000.25');
  });
});

describe('formatINRCompact', () => {
  it('formats lakhs and crores concisely for tight KPI slots', () => {
    expect(formatINRCompact('264000.00')).toBe('₹2.64 L');
    expect(formatINRCompact('120000.00')).toBe('₹1.20 L');
    expect(formatINRCompact('12500000.00')).toBe('₹1.25 Cr');
    expect(formatINRCompact('54000.00')).toBe('₹54,000');
  });
});

describe('money strings in copy', () => {
  it('formats decimal money amounts without changing counts or dates', () => {
    expect(formatMoneyStringsInText('6 licenses; saving is 6500.00 from 10000.00 per month.')).toBe(
      '6 licenses; saving is ₹6,500.00 from ₹10,000.00 per month.',
    );
  });
});

describe('date and relative formatting', () => {
  it('formats ISO dates as 15 Jan 2027 in Asia/Kolkata', () => {
    expect(formatDate('2027-01-15')).toBe('15 Jan 2027');
    expect(formatDate('2026-12-14T20:00:00Z')).toBe('15 Dec 2026');
    expect(formatDate(null)).toBe('—');
  });

  it('formats timestamps with IST suffix', () => {
    expect(formatDateTime('2027-01-15T09:30:00+05:30')).toBe('15 Jan 2027, 09:30 IST');
    expect(formatDashboardTimestamp('2026-12-14T16:05:00+05:30')).toBe('14 Dec 2026, 4:05 pm IST');
  });

  it('formats relative days cleanly', () => {
    expect(formatRelativeDays(9)).toBe('in 9 days');
    expect(formatRelativeDays(1)).toBe('in 1 day');
    expect(formatRelativeDays(0)).toBe('today');
    expect(formatRelativeDays(-1)).toBe('1 day overdue');
    expect(formatRelativeDays(-3)).toBe('3 days overdue');
  });

  it('formats percentages consistently', () => {
    expect(formatPercent(48.5)).toBe('48.5%');
    expect(formatPercent(90, 0)).toBe('90%');
    expect(formatPercent(null)).toBe('—');
  });
});

describe('currency input helpers', () => {
  it('normalizes and groups en-IN digits while typing', () => {
    expect(normalizeCurrencyInput('₹1,20,000.50')).toBe('120000.50');
    expect(formatCurrencyInputDisplay('120000')).toBe('1,20,000');
    expect(formatCurrencyInputDisplay('264000.5')).toBe('2,64,000.5');
  });

  it('keeps empty input empty and sanitizes leading zeros, symbols, and repeated dots', () => {
    expect(formatCurrencyInputDisplay('')).toBe('');
    expect(formatCurrencyInputDisplay('₹abc')).toBe('');
    expect(formatCurrencyInputDisplay('00012.345.67')).toBe('12.34');
    expect(formatCurrencyInputDisplay('.5')).toBe('0.5');
    expect(normalizeCurrencyInput('')).toBe('');
    expect(normalizeCurrencyInput('₹letters')).toBe('');
    expect(normalizeCurrencyInput('00012')).toBe('12');
    expect(normalizeCurrencyInput('000.')).toBe('0.');
    expect(normalizeCurrencyInput('.5')).toBe('0.5');
  });
});

describe('date and minor-unit helpers', () => {
  it('uses IST calendar days and rejects malformed or impossible dates', () => {
    const instant = new Date('2026-12-14T20:00:00Z');
    expect(todayISTString(instant)).toBe('2026-12-15');
    expect(daysUntilIST(' 2026-12-16 ', instant)).toBe(1);
    expect(daysUntilIST('2026-12-14', instant)).toBe(-1);
    expect(daysUntilIST('no-date', instant)).toBeNull();
    expect(daysUntilIST('2026-99-99', instant)).toBeNull();
  });

  it('converts two-place money strings to exact minor units and back', () => {
    expect(moneyToMinorUnits('1,20,000.05')).toBe(12_000_005n);
    expect(moneyToMinorUnits('-12.5')).toBe(-1250n);
    expect(formatMoneyFromMinorUnits(12_000_005n)).toBe('120000.05');
    expect(formatMoneyFromMinorUnits(-5n)).toBe('-0.05');
    expect(formatMoneyFromMinorUnits(0n)).toBe('0.00');
    expect(() => moneyToMinorUnits('1.005')).toThrow(/at most two/);
    expect(() => moneyToMinorUnits('₹5.00')).toThrow(/decimal strings/);
  });
});

describe('numeric edge cases', () => {
  it('rejects invalid numeric inputs and rounds fractional values half up', () => {
    expect(formatINR(Number.NaN)).toBe('—');
    expect(formatINR(Number.POSITIVE_INFINITY)).toBe('—');
    expect(formatINR('1.234')).toBe('₹1.23');
    expect(formatINR('1.235')).toBe('₹1.24');
    expect(formatINR('1.999')).toBe('₹2.00');
    expect(formatINRCompact(undefined)).toBe('—');
    expect(formatINRCompact('not money')).toBe('—');
    expect(formatINRCompact(Number.POSITIVE_INFINITY)).toBe('—');
    expect(formatINRCompact('-125000.00')).toBe('-₹1.25 L');
    expect(formatINRCompact('-12500000.00')).toBe('-₹1.25 Cr');
  });

  it('handles invalid date objects, timestamps, day offsets, and percentages', () => {
    const invalidDate = new Date(Number.NaN);
    expect(formatDate('')).toBe('—');
    expect(formatDate(invalidDate)).toBe('—');
    expect(formatDateTime(undefined)).toBe('—');
    expect(formatDateTime(invalidDate)).toBe('—');
    expect(formatDashboardTimestamp(null)).toBe('—');
    expect(formatDashboardTimestamp(invalidDate)).toBe('—');
    expect(formatRelativeDays(Number.NaN)).toBe('—');
    expect(formatRelativeDays(1.9)).toBe('in 1 day');
    expect(formatRelativeDays(-1.9)).toBe('1 day overdue');
    expect(formatPercent(undefined)).toBe('—');
    expect(formatPercent(Number.NaN)).toBe('—');
  });
});
