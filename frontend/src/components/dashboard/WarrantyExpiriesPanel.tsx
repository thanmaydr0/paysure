import { ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyState, ErrorState, Panel, Skeleton, StatusDot } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDate, formatRelativeDays } from '@/lib/format';
import type { WarrantyExpiriesResponse, WarrantyExpiryItem } from '@/types/api';

export interface WarrantyExpiriesPanelProps {
  data: WarrantyExpiriesResponse | undefined;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function WarrantyExpiriesPanel({
  data,
  loading,
  error,
  onRetry,
}: WarrantyExpiriesPanelProps) {
  const navigate = useNavigate();

  const overdueCount = data?.overdue.length ?? 0;
  const upcomingCount = data?.upcoming.length ?? 0;
  const isEmpty = !loading && !error && overdueCount === 0 && upcomingCount === 0;

  function renderDesktopRow(item: WarrantyExpiryItem, isOverdue: boolean) {
    return (
      <tr
        key={item.id}
        tabIndex={0}
        onClick={() => navigate(`/assets/${item.id}`)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate(`/assets/${item.id}`);
          }
        }}
        className={cn(
          'h-[46px] cursor-pointer border-b border-hairline transition-colors hover:bg-subtle',
          isOverdue && 'bg-danger-tint/25 hover:bg-danger-tint/45',
        )}
      >
        <td className="px-3 text-table font-medium text-ink">
          <div className="flex items-center gap-2">
            <span className="truncate">{item.asset_name}</span>
            {isOverdue && <StatusDot tone="danger" label="Expired" />}
          </div>
        </td>
        <td className="whitespace-nowrap px-3 font-mono text-table tabular-nums text-ink">
          {item.asset_code}
        </td>
        <td className="whitespace-nowrap px-3 text-table text-secondary">
          {item.assigned_employee ? item.assigned_employee.employee_name : 'Unassigned'}
        </td>
        <td className="whitespace-nowrap px-3 text-right text-table">
          <span className="block font-mono tabular-nums text-ink">
            {formatDate(item.warranty_expiry_date)}
          </span>
          <span
            className={cn(
              'block text-caption tabular-nums',
              isOverdue ? 'font-medium text-danger' : 'text-warn',
            )}
          >
            {formatRelativeDays(item.days_until)}
          </span>
        </td>
      </tr>
    );
  }

  function renderMobileCards(items: WarrantyExpiryItem[], isOverdue: boolean) {
    return items.map((item) => (
      <div
        key={item.id}
        tabIndex={0}
        onClick={() => navigate(`/assets/${item.id}`)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate(`/assets/${item.id}`);
          }
        }}
        className={cn(
          'cursor-pointer space-y-2 border-b border-hairline p-3.5 transition-colors hover:bg-subtle',
          isOverdue && 'bg-danger-tint/25',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-ink">{item.asset_name}</p>
            <p className="font-mono text-caption text-secondary">{item.asset_code}</p>
          </div>
          <StatusDot
            tone={isOverdue ? 'danger' : 'warn'}
            label={isOverdue ? 'Expired' : 'Expiring soon'}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 text-caption">
          <div>
            <span className="block text-secondary">Assigned to</span>
            <span className="text-ink">
              {item.assigned_employee ? item.assigned_employee.employee_name : 'Unassigned'}
            </span>
          </div>
          <div className="text-right">
            <span className="block text-secondary">Warranty expiry</span>
            <span className="font-mono tabular-nums text-ink">
              {formatDate(item.warranty_expiry_date)}
            </span>
            <span className={cn('block', isOverdue ? 'font-medium text-danger' : 'text-warn')}>
              {formatRelativeDays(item.days_until)}
            </span>
          </div>
        </div>
      </div>
    ));
  }

  return (
    <Panel
      title="Warranty Expiring"
      description="Non-retired assets with expired warranties or expiry within 30 days."
      noPadding
      className="flex flex-col"
    >
      {error && !data ? (
        <div className="p-5">
          <ErrorState title="Unable to load warranty expiries" message={error} onRetry={onRetry} />
        </div>
      ) : loading || !data ? (
        <div className="divide-y divide-hairline">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 px-4 py-3">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-4 w-24" />
            </div>
          ))}
        </div>
      ) : isEmpty ? (
        <EmptyState
          icon={ShieldAlert}
          title="No warranties expiring in the next 30 days."
          description="Active asset hardware warranties extend beyond the 30-day window."
          className="py-10"
        />
      ) : (
        <>
          <div className="sm:hidden">
            {overdueCount > 0 && (
              <>
                <div className="border-b border-danger-border bg-danger-tint/70 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-danger">
                  Expired ({overdueCount})
                </div>
                {renderMobileCards(data.overdue, true)}
              </>
            )}
            {upcomingCount > 0 && (
              <>
                {overdueCount > 0 && (
                  <div className="border-b border-hairline bg-subtle px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-secondary">
                    Expiring within 30 days ({upcomingCount})
                  </div>
                )}
                {renderMobileCards(data.upcoming, false)}
              </>
            )}
          </div>

          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse rounded-none text-left">
              <thead>
                <tr className="h-9 border-b border-hairline bg-subtle">
                  <th className="px-3 text-caption font-medium text-secondary">Name</th>
                  <th className="px-3 text-caption font-medium text-secondary">Code</th>
                  <th className="px-3 text-caption font-medium text-secondary">Assigned to</th>
                  <th className="px-3 text-right text-caption font-medium text-secondary">
                    Expiry date
                  </th>
                </tr>
              </thead>
              <tbody>
                {overdueCount > 0 && (
                  <>
                    <tr className="border-b border-hairline bg-danger-tint/70">
                      <th
                        colSpan={4}
                        scope="colgroup"
                        className="px-3.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-danger"
                      >
                        Expired ({overdueCount})
                      </th>
                    </tr>
                    {data.overdue.map((item) => renderDesktopRow(item, true))}
                  </>
                )}
                {upcomingCount > 0 && (
                  <>
                    {overdueCount > 0 && (
                      <tr className="border-b border-hairline bg-subtle">
                        <th
                          colSpan={4}
                          scope="colgroup"
                          className="px-3.5 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-secondary"
                        >
                          Expiring within 30 days ({upcomingCount})
                        </th>
                      </tr>
                    )}
                    {data.upcoming.map((item) => renderDesktopRow(item, false))}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}
