import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import { Select } from './Select';

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  className?: string;
}

export function Pagination({
  page,
  pageSize,
  total,
  totalPages,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  className,
}: PaginationProps) {
  const safeTotalPages = Math.max(totalPages, 1);
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-t border-hairline bg-surface px-4 py-2.5 text-caption text-secondary',
        className,
      )}
    >
      <div className="tabular-nums">
        {total === 0 ? (
          <span>Showing 0 results</span>
        ) : (
          <span>
            Showing <strong className="font-medium text-ink">{start}</strong>–
            <strong className="font-medium text-ink">{end}</strong> of{' '}
            <strong className="font-medium text-ink">{total}</strong>
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {onPageSizeChange && (
          <div className="flex items-center gap-2">
            <span id="rows-per-page-label">Rows</span>
            <Select
              aria-label="Rows per page"
              value={String(pageSize)}
              onValueChange={(next) => onPageSizeChange(Number(next))}
              options={pageSizeOptions.map((size) => ({
                value: String(size),
                label: String(size),
              }))}
              className="h-7 w-[72px] text-caption"
            />
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            leftIcon={<ChevronLeft size={14} strokeWidth={1.5} />}
          >
            Previous
          </Button>
          <span className="px-1.5 font-mono text-caption tabular-nums text-ink">
            {page} / {safeTotalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= safeTotalPages || total === 0}
            onClick={() => onPageChange(page + 1)}
            rightIcon={<ChevronRight size={14} strokeWidth={1.5} />}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
