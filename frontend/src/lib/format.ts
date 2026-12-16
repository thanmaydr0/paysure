import { differenceInCalendarDays, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';

const IST_TIMEZONE = 'Asia/Kolkata';

/**
 * Returns the current calendar date ("YYYY-MM-DD") in Asia/Kolkata.
 */
export function todayISTString(now: Date = new Date()): string {
  return formatInTimeZone(now, IST_TIMEZONE, 'yyyy-MM-dd');
}

/**
 * Computes signed calendar-day difference between an ISO date ("YYYY-MM-DD") and today in IST.
 * Positive values mean days remaining; negative values mean days past.
 */
export function daysUntilIST(isoDate: string, now: Date = new Date()): number | null {
  const match = /^\d{4}-\d{2}-\d{2}$/.exec(isoDate.trim());
  if (!match) return null;
  const target = parseISO(`${isoDate.trim()}T00:00:00Z`);
  const today = parseISO(`${todayISTString(now)}T00:00:00Z`);
  if (Number.isNaN(target.getTime()) || Number.isNaN(today.getTime())) return null;
  return differenceInCalendarDays(target, today);
}

const inrIntegerFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

function parseNumericParts(value: string | number): {
  negative: boolean;
  integerDigits: string;
  fractionDigits: string;
  numeric: number;
} | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const negative = value < 0;
    const fixed = Math.abs(value).toFixed(2);
    const [intPart = '0', fracPart = '00'] = fixed.split('.');
    return {
      negative,
      integerDigits: intPart,
      fractionDigits: fracPart,
      numeric: value,
    };
  }

  const normalized = value.trim().replaceAll(',', '');
  if (!/^-?\d+(?:\.\d+)?$/.test(normalized)) {
    return null;
  }
  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [rawInt = '0', rawFrac = ''] = unsigned.split('.');

  // Round to 2 decimal places when >2 fractional digits are supplied
  let intValue = BigInt(rawInt || '0');
  let fracNum: number;
  if (rawFrac.length <= 2) {
    fracNum = Number(rawFrac.padEnd(2, '0'));
  } else {
    const firstTwo = Number(rawFrac.slice(0, 2));
    const thirdDigit = Number(rawFrac[2]);
    const rounded = thirdDigit >= 5 ? firstTwo + 1 : firstTwo;
    if (rounded >= 100) {
      intValue += 1n;
      fracNum = 0;
    } else {
      fracNum = rounded;
    }
  }

  return {
    negative,
    integerDigits: intValue.toString(),
    fractionDigits: String(fracNum).padStart(2, '0'),
    numeric: Number(normalized),
  };
}

export interface FormatINROptions {
  /** Omit ".00" only in compact KPI contexts when the fractional value is zero. */
  hideZeroDecimals?: boolean;
}

export function formatINR(
  value: string | number | null | undefined,
  options: FormatINROptions = {},
): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const parts = parseNumericParts(value);
  if (!parts) {
    return '—';
  }

  const formattedInt = inrIntegerFormatter.format(BigInt(parts.integerDigits));
  const prefix = parts.negative ? '-₹' : '₹';

  if (options.hideZeroDecimals && parts.fractionDigits === '00') {
    return `${prefix}${formattedInt}`;
  }
  return `${prefix}${formattedInt}.${parts.fractionDigits}`;
}

export function formatMoneyStringsInText(value: string): string {
  return value.replace(/\b\d+\.\d{2}\b/g, (amount) => formatINR(amount));
}

export function moneyToMinorUnits(value: string): bigint {
  const normalized = value.trim().replaceAll(',', '');
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(normalized)) {
    throw new Error('Money values must be decimal strings with at most two fractional digits.');
  }
  const negative = normalized.startsWith('-');
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [integerPart = '0', fractionPart = ''] = unsigned.split('.');
  const minor = BigInt(integerPart) * 100n + BigInt(fractionPart.padEnd(2, '0'));
  return negative ? -minor : minor;
}

export function formatMoneyFromMinorUnits(minorUnits: bigint): string {
  const negative = minorUnits < 0n;
  const absolute = negative ? -minorUnits : minorUnits;
  const integerPart = absolute / 100n;
  const fractionPart = String(absolute % 100n).padStart(2, '0');
  return `${negative ? '-' : ''}${integerPart}.${fractionPart}`;
}

/**
 * Compact INR notation (e.g. ₹2.64 L, ₹1.25 Cr) intended ONLY for tight chart/KPI slots.
 * Always pair with `formatINR(value)` in a tooltip or title attribute.
 */
export function formatINRCompact(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const parts = parseNumericParts(value);
  if (!parts || !Number.isFinite(parts.numeric)) {
    return '—';
  }

  const abs = Math.abs(parts.numeric);
  const sign = parts.negative ? '-' : '';

  if (abs >= 10_000_000) {
    const crores = abs / 10_000_000;
    return `${sign}₹${crores.toFixed(2)} Cr`;
  }
  if (abs >= 100_000) {
    const lakhs = abs / 100_000;
    return `${sign}₹${lakhs.toFixed(2)} L`;
  }
  return formatINR(value, { hideZeroDecimals: true });
}

/**
 * Format an ISO date ("2027-01-15") or timestamp into "15 Jan 2027" in Asia/Kolkata.
 */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const dateObj = typeof value === 'string' ? parseISO(value) : value;
  if (Number.isNaN(dateObj.getTime())) return '—';

  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return formatInTimeZone(`${value.trim()}T00:00:00+05:30`, IST_TIMEZONE, 'd MMM yyyy');
  }
  return formatInTimeZone(dateObj, IST_TIMEZONE, 'd MMM yyyy');
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const dateObj = typeof value === 'string' ? parseISO(value) : value;
  if (Number.isNaN(dateObj.getTime())) return '—';
  return `${formatInTimeZone(dateObj, IST_TIMEZONE, 'd MMM yyyy, HH:mm')} IST`;
}

export function formatDashboardTimestamp(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const dateObj = typeof value === 'string' ? parseISO(value) : value;
  if (Number.isNaN(dateObj.getTime())) return '—';
  const formatted = formatInTimeZone(dateObj, IST_TIMEZONE, 'd MMM yyyy, h:mm a');
  return `${formatted.replace(/\b(AM|PM)\b/g, (m) => m.toLowerCase())} IST`;
}

export function formatRelativeDays(daysUntil: number): string {
  if (!Number.isFinite(daysUntil)) return '—';
  const rounded = Math.trunc(daysUntil);
  if (rounded === 0) return 'today';
  if (rounded === 1) return 'in 1 day';
  if (rounded > 1) return `in ${rounded} days`;
  const overdue = Math.abs(rounded);
  return overdue === 1 ? '1 day overdue' : `${overdue} days overdue`;
}

export function formatPercent(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return `${value.toFixed(decimals)}%`;
}

/**
 * Format raw input string for CurrencyInput display using en-IN integer grouping.
 * Keeps user typing natural while preserving at most 2 decimal places.
 */
export function formatCurrencyInputDisplay(cleanDecimal: string): string {
  if (!cleanDecimal) return '';
  const sanitized = cleanDecimal.replace(/[^\d.]/g, '');
  if (!sanitized) return '';

  const dotIndex = sanitized.indexOf('.');
  const hasDot = dotIndex !== -1;
  const intRaw = (hasDot ? sanitized.slice(0, dotIndex) : sanitized).replace(/^0+(?=\d)/, '');
  const fracRaw = hasDot
    ? sanitized
        .slice(dotIndex + 1)
        .replace(/\./g, '')
        .slice(0, 2)
    : '';

  const formattedInt = intRaw ? inrIntegerFormatter.format(BigInt(intRaw)) : '0';
  return hasDot ? `${formattedInt}.${fracRaw}` : formattedInt;
}

export function normalizeCurrencyInput(rawInput: string): string {
  const stripped = rawInput.replace(/[^\d.]/g, '');
  if (!stripped) return '';
  const dotIndex = stripped.indexOf('.');
  if (dotIndex === -1) {
    return stripped.replace(/^0+(?=\d)/, '');
  }
  const intPart = stripped.slice(0, dotIndex).replace(/^0+(?=\d)/, '') || '0';
  const fracPart = stripped
    .slice(dotIndex + 1)
    .replace(/\./g, '')
    .slice(0, 2);
  return `${intPart}.${fracPart}`;
}
