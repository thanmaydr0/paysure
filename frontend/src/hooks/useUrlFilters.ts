import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { SortOrder } from '@/types/api';

export interface UrlFilterDefaults<TFilters extends Record<string, string>> {
  filters: TFilters;
  defaultSort?: string;
  defaultOrder?: SortOrder;
  defaultPageSize?: number;
}

export function useUrlFilters<TFilters extends Record<string, string>>(
  defaults: UrlFilterDefaults<TFilters>,
) {
  const [searchParams, setSearchParams] = useSearchParams();
  const defaultPageSize = defaults.defaultPageSize ?? 25;
  const defaultOrder: SortOrder = defaults.defaultOrder ?? 'asc';
  const defaultSort = defaults.defaultSort ?? '';

  const state = useMemo(() => {
    const q = searchParams.get('q') ?? '';
    const pageRaw = Number(searchParams.get('page') ?? '1');
    const page = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;
    const sizeRaw = Number(searchParams.get('page_size') ?? String(defaultPageSize));
    const pageSize =
      Number.isInteger(sizeRaw) && sizeRaw >= 1 && sizeRaw <= 100 ? sizeRaw : defaultPageSize;
    const sort = searchParams.get('sort') ?? defaultSort;
    const rawOrder = searchParams.get('order');
    const order: SortOrder = rawOrder === 'asc' || rawOrder === 'desc' ? rawOrder : defaultOrder;

    const filters = { ...defaults.filters };
    for (const key of Object.keys(defaults.filters) as Array<keyof TFilters>) {
      const value = searchParams.get(String(key));
      if (value !== null) {
        filters[key] = value as TFilters[keyof TFilters];
      }
    }

    const hasActiveFilters =
      q.trim().length > 0 ||
      (Object.keys(defaults.filters) as Array<keyof TFilters>).some(
        (key) => filters[key] !== defaults.filters[key],
      );

    return { q, page, pageSize, sort, order, filters, hasActiveFilters };
  }, [searchParams, defaults.filters, defaultPageSize, defaultSort, defaultOrder]);

  const setParamUpdates = useCallback(
    (updates: Record<string, string | number | null>, resetPage = false) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (resetPage) {
            next.delete('page');
          }
          for (const [key, value] of Object.entries(updates)) {
            if (value === null || value === '' || (key === 'page' && value === 1)) {
              next.delete(key);
            } else {
              next.set(key, String(value));
            }
          }
          return next;
        },
        { replace: false },
      );
    },
    [setSearchParams],
  );

  const setSearch = useCallback(
    (q: string) => setParamUpdates({ q: q.trim() ? q : null }, true),
    [setParamUpdates],
  );

  const setFilter = useCallback(
    <K extends keyof TFilters>(key: K, value: TFilters[K]) => {
      const defaultVal = defaults.filters[key];
      setParamUpdates({ [String(key)]: value === defaultVal ? null : value }, true);
    },
    [defaults.filters, setParamUpdates],
  );

  const setSort = useCallback(
    (sort: string, order: SortOrder) => {
      setParamUpdates(
        {
          sort: sort === defaultSort ? null : sort,
          order: order === defaultOrder && sort === defaultSort ? null : order,
        },
        true,
      );
    },
    [defaultOrder, defaultSort, setParamUpdates],
  );

  const setPage = useCallback(
    (page: number) => setParamUpdates({ page: page <= 1 ? null : page }, false),
    [setParamUpdates],
  );

  const setPageSize = useCallback(
    (size: number) => setParamUpdates({ page_size: size === defaultPageSize ? null : size }, true),
    [defaultPageSize, setParamUpdates],
  );

  const clearFilters = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('q');
        next.delete('page');
        for (const key of Object.keys(defaults.filters)) {
          next.delete(key);
        }
        return next;
      },
      { replace: false },
    );
  }, [defaults.filters, setSearchParams]);

  return {
    ...state,
    setSearch,
    setFilter,
    setSort,
    setPage,
    setPageSize,
    clearFilters,
  };
}
