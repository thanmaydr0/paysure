export type SemanticTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral' | 'accent';

const DOMAIN_STATUS_TONE: Record<string, SemanticTone> = {
  Active: 'ok',
  Available: 'ok',
  Valid: 'ok',
  Upcoming: 'info',
  Assigned: 'info',
  'Under Maintenance': 'warn',
  'Expiring soon': 'warn',
  'Due soon': 'warn',
  Overdue: 'danger',
  Expired: 'danger',
  Inactive: 'neutral',
  Retired: 'neutral',
  Cancelled: 'neutral',
  'Not applicable': 'neutral',
};

export function getStatusTone(status: string): SemanticTone {
  return DOMAIN_STATUS_TONE[status] ?? 'neutral';
}
