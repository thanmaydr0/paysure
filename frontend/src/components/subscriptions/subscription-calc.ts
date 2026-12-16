import type { BillingCycle } from '@/types/api';

export const CYCLE_UNIT_LABELS: Record<BillingCycle, string> = {
  Monthly: '/ month',
  Quarterly: '/ quarter',
  'Half-Yearly': '/ 6 months',
  Yearly: '/ year',
};

const CYCLE_MONTHS: Record<BillingCycle, number> = {
  Monthly: 1,
  Quarterly: 3,
  'Half-Yearly': 6,
  Yearly: 12,
};

const ANNUAL_MULTIPLIER: Record<BillingCycle, bigint> = {
  Monthly: 12n,
  Quarterly: 4n,
  'Half-Yearly': 2n,
  Yearly: 1n,
};

function daysInCalendarMonth(year: number, month1To12: number): number {
  if (month1To12 === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    return isLeap ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month1To12) ? 30 : 31;
}

/**
 * Advances an ISO calendar date ("YYYY-MM-DD") by one billing cycle using the
 * same month-end clamping semantics as Python dateutil.relativedelta.
 */
export function addBillingCycle(isoDate: string, cycle: BillingCycle): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const totalMonths = year * 12 + (month - 1) + CYCLE_MONTHS[cycle];
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(day, daysInCalendarMonth(nextYear, nextMonth));

  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function parsePaise(costStr: string): bigint | null {
  const normalized = costStr.trim().replaceAll(',', '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [intPart = '0', fracPart = ''] = normalized.split('.');
  const paise = BigInt(intPart || '0') * 100n + BigInt(fracPart.padEnd(2, '0'));
  return paise > 0n ? paise : null;
}

function formatPaise(paise: bigint): string {
  const intPart = paise / 100n;
  const fracPart = paise % 100n;
  return `${intPart.toString()}.${fracPart.toString().padStart(2, '0')}`;
}

export function computeMonthlyAndAnnualPreview(
  costStr: string,
  cycle: BillingCycle,
): { monthly: string; annual: string } | null {
  const paise = parsePaise(costStr);
  if (paise === null) return null;

  const divisor = BigInt(CYCLE_MONTHS[cycle]);
  // Half-up division in paise: (2 * paise + divisor) / (2 * divisor)
  const monthlyPaise = (paise * 2n + divisor) / (2n * divisor);
  const annualPaise = paise * ANNUAL_MULTIPLIER[cycle];

  return {
    monthly: formatPaise(monthlyPaise),
    annual: formatPaise(annualPaise),
  };
}

export function computeUtilizationPreview(
  total: number,
  used: number,
): { unused: number; percent: number; isLow: boolean } | null {
  if (
    !Number.isInteger(total) ||
    total <= 0 ||
    !Number.isInteger(used) ||
    used < 0 ||
    used > total
  ) {
    return null;
  }
  const unused = total - used;
  const percent = Math.round((used * 1000) / total) / 10;
  return {
    unused,
    percent,
    isLow: used * 2 < total,
  };
}
