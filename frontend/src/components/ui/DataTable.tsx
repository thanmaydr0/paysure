import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { PaginationMeta, SortOrder } from '@/types/api';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { Pagination } from './Pagination';
import { Skeleton } from './Skeleton';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  mono?: boolean;
  sortable?: boolean;
  sortKey?: string;
  width?: string;
  headerClassName?: string;
  cellClassName?: string;
  mobileRole?: 'primary' | 'status' | 'meta' | 'hidden';
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string | number;
  loading?: boolean;
  skeletonRows?: number;
  error?: string | null;
  onRetry?: () => void;
  sort?: string;
  order?: SortOrder;
  onSortChange?: (sortKey: string, nextOrder: SortOrder) => void;
  onRowClick?: (row: T) => void;
  getRowClassName?: (row: T) => string | undefined;
  stickyFirstColumn?: boolean;
  mobileMode?: 'stack' | 'scroll';
  emptyState?: ReactNode;
  meta?: PaginationMeta;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  className?: string;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('a, button, input, select, textarea, [role="button"]'));
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  loading = false,
  skeletonRows = 6,
  error = null,
  onRetry,
  sort,
  order = 'asc',
  onSortChange,
  onRowClick,
  getRowClassName,
  stickyFirstColumn = true,
  mobileMode = 'stack',
  emptyState,
  meta,
  onPageChange,
  onPageSizeChange,
  className,
}: DataTableProps<T>) {
  if (error) {
    return <ErrorState message={error} onRetry={onRetry} className={className} />;
  }

  function handleSort(column: DataTableColumn<T>) {
    if (!column.sortable || !onSortChange) return;
    const key = column.sortKey ?? column.key;
    const nextOrder: SortOrder = sort === key && order === 'asc' ? 'desc' : 'asc';
    onSortChange(key, nextOrder);
  }

  function handleRowActivate(row: T, event: MouseEvent<HTMLElement>) {
    if (!onRowClick || isInteractiveTarget(event.target)) return;
    onRowClick(row);
  }

  function handleRowKeyDown(row: T, event: KeyboardEvent<HTMLElement>) {
    if (!onRowClick || isInteractiveTarget(event.target)) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onRowClick(row);
    }
  }

  const primaryCol = columns.find((col) => col.mobileRole === 'primary') ?? columns[0] ?? null;
  const statusCol = columns.find((col) => col.mobileRole === 'status') ?? null;
  const explicitMetaCols = columns.filter((col) => col.mobileRole === 'meta');
  const metaCols = (
    explicitMetaCols.length > 0
      ? explicitMetaCols
      : columns.filter(
          (col) => col !== primaryCol && col !== statusCol && col.mobileRole !== 'hidden',
        )
  ).slice(0, 3);

  const renderDesktopTable = (visibilityClass: string) => (
    <div className={cn('overflow-x-auto', visibilityClass)}>
      <table className="w-full border-collapse rounded-none text-left">
        <thead>
          <tr className="h-9 border-b border-hairline bg-subtle">
            {columns.map((column, index) => {
              const colSortKey = column.sortKey ?? column.key;
              const isSorted = Boolean(column.sortable && sort === colSortKey);
              const ariaSort: 'ascending' | 'descending' | 'none' | undefined = column.sortable
                ? isSorted
                  ? order === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none'
                : undefined;
              const isPinned = stickyFirstColumn && index === 0;

              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={ariaSort}
                  style={column.width ? { width: column.width } : undefined}
                  className={cn(
                    'sticky top-0 z-10 whitespace-nowrap bg-subtle px-3.5 text-caption font-medium text-secondary',
                    column.align === 'right' && 'text-right',
                    isPinned && 'left-0 z-20 shadow-[inset_-1px_0_0_var(--color-border)]',
                    column.headerClassName,
                  )}
                >
                  {column.sortable && onSortChange ? (
                    <button
                      type="button"
                      onClick={() => handleSort(column)}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-sm py-0.5 text-caption font-medium text-secondary transition-colors hover:text-ink',
                        column.align === 'right' && 'flex-row-reverse',
                        isSorted && 'text-ink',
                      )}
                    >
                      <span>{column.header}</span>
                      {isSorted ? (
                        order === 'asc' ? (
                          <ArrowUp size={13} strokeWidth={1.75} className="text-accent" />
                        ) : (
                          <ArrowDown size={13} strokeWidth={1.75} className="text-accent" />
                        )
                      ) : (
                        <ArrowUpDown size={12} strokeWidth={1.5} className="text-tertiary" />
                      )}
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody className="divide-y divide-hairline bg-surface">
          {loading ? (
            Array.from({ length: skeletonRows }).map((_, rowIndex) => (
              <tr key={`skeleton-${rowIndex}`} className="h-10">
                {columns.map((column, colIndex) => (
                  <td
                    key={column.key}
                    className={cn(
                      'px-3.5',
                      stickyFirstColumn &&
                        colIndex === 0 &&
                        'sticky left-0 bg-surface shadow-[inset_-1px_0_0_var(--color-border)]',
                    )}
                  >
                    <Skeleton
                      className={cn(
                        'h-3.5',
                        colIndex === 0
                          ? 'w-32'
                          : column.align === 'right'
                            ? 'ml-auto w-20'
                            : 'w-24',
                      )}
                    />
                  </td>
                ))}
              </tr>
            ))
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="p-0">
                {emptyState ?? (
                  <EmptyState
                    title="No records found"
                    description="No rows match the current view."
                  />
                )}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const rowClassName = getRowClassName?.(row);
              return (
                <tr
                  key={getRowKey(row)}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? (event) => handleRowActivate(row, event) : undefined}
                  onKeyDown={onRowClick ? (event) => handleRowKeyDown(row, event) : undefined}
                  className={cn(
                    'group h-10 transition-colors duration-150 hover:bg-subtle',
                    onRowClick && 'cursor-pointer',
                    rowClassName,
                  )}
                >
                  {columns.map((column, index) => {
                    const isPinned = stickyFirstColumn && index === 0;
                    return (
                      <td
                        key={column.key}
                        className={cn(
                          'whitespace-nowrap px-3.5 text-table text-ink',
                          column.align === 'right' && 'text-right',
                          column.mono && 'font-mono tabular-nums',
                          isPinned &&
                            cn(
                              'sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--color-border)] group-hover:bg-subtle',
                              rowClassName ? 'bg-inherit' : 'bg-surface',
                            ),
                          column.cellClassName,
                        )}
                      >
                        {column.render(row)}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );

  const renderMobileStacked = () => (
    <div className="divide-y divide-hairline sm:hidden">
      {loading ? (
        Array.from({ length: Math.min(skeletonRows, 4) }).map((_, index) => (
          <div key={`m-skel-${index}`} className="space-y-2.5 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-4 w-16" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3.5 w-20" />
            </div>
          </div>
        ))
      ) : rows.length === 0 ? (
        <div>
          {emptyState ?? (
            <EmptyState title="No records found" description="No rows match the current view." />
          )}
        </div>
      ) : (
        rows.map((row) => {
          const rowClassName = getRowClassName?.(row);
          return (
            <div
              key={getRowKey(row)}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={onRowClick ? (event) => handleRowActivate(row, event) : undefined}
              onKeyDown={onRowClick ? (event) => handleRowKeyDown(row, event) : undefined}
              className={cn(
                'bg-surface p-3.5 transition-colors hover:bg-subtle',
                onRowClick && 'cursor-pointer',
                rowClassName,
              )}
            >
              <div className="flex items-start justify-between gap-3">
                {primaryCol && (
                  <div className="min-w-0 flex-1 text-base font-semibold text-ink">
                    {primaryCol.render(row)}
                  </div>
                )}
                {statusCol && <div className="shrink-0">{statusCol.render(row)}</div>}
              </div>
              {metaCols.length > 0 && (
                <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2">
                  {metaCols.map((col) => (
                    <div key={col.key} className="min-w-0">
                      <dt className="text-caption text-secondary">{col.header}</dt>
                      <dd
                        className={cn(
                          'truncate text-table text-ink',
                          col.mono && 'font-mono tabular-nums',
                        )}
                      >
                        {col.render(row)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          );
        })
      )}
    </div>
  );

  return (
    <div className={cn('overflow-hidden border border-hairline bg-surface', className)}>
      {mobileMode === 'stack' ? (
        <>
          {renderMobileStacked()}
          {renderDesktopTable('hidden sm:block')}
        </>
      ) : (
        renderDesktopTable('block')
      )}

      {meta && onPageChange && (
        <Pagination
          page={meta.page}
          pageSize={meta.page_size}
          total={meta.total}
          totalPages={meta.total_pages}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      )}
    </div>
  );
}
