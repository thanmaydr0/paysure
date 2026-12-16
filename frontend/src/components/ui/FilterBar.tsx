import { useEffect, useState, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './Button';
import { Input } from './Input';

export interface FilterBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  debounceMs?: number;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records',
  debounceMs = 300,
  hasActiveFilters = false,
  onClearFilters,
  children,
  actions,
  className,
}: FilterBarProps) {
  const [draftOverride, setDraftOverride] = useState<string | null>(null);
  const inputValue = draftOverride ?? searchValue;

  useEffect(() => {
    if (draftOverride === null) return;
    const timer = setTimeout(() => {
      const next = draftOverride;
      setDraftOverride(null);
      if (next !== searchValue) {
        onSearchChange(next);
      }
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [draftOverride, searchValue, debounceMs, onSearchChange]);

  return (
    <div
      className={cn(
        'flex flex-col gap-2.5 border border-hairline bg-surface p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <div className="w-full sm:w-[280px]">
          <Input
            type="search"
            value={inputValue}
            onChange={(event) => setDraftOverride(event.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            leftAdornment={<Search size={14} strokeWidth={1.5} />}
            rightAdornment={
              inputValue ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setDraftOverride(null);
                    onSearchChange('');
                  }}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-secondary hover:bg-subtle hover:text-ink"
                >
                  <X size={13} strokeWidth={1.75} />
                </button>
              ) : undefined
            }
          />
        </div>

        {children}

        {hasActiveFilters && onClearFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setDraftOverride(null);
              onClearFilters();
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
