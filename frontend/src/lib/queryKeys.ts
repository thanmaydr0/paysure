import type { QueryClient } from '@tanstack/react-query';
import type { AssetListParams, EmployeeListParams, SubscriptionListParams } from '@/types/api';

export const queryKeys = {
  dashboard: {
    all: ['dashboard'] as const,
    summary: () => ['dashboard', 'summary'] as const,
    expenses: () => ['dashboard', 'expenses'] as const,
    upcomingRenewals: () => ['dashboard', 'upcoming-renewals'] as const,
    warrantyExpiries: () => ['dashboard', 'warranty-expiries'] as const,
    nextRenewalFallback: () => ['dashboard', 'next-renewal-fallback'] as const,
  },
  employees: {
    all: ['employees'] as const,
    lists: () => ['employees', 'list'] as const,
    list: (params: EmployeeListParams) => ['employees', 'list', params] as const,
    departments: () => ['employees', 'departments'] as const,
    details: () => ['employees', 'detail'] as const,
    detail: (employeeId: number) => ['employees', 'detail', employeeId] as const,
    assets: (employeeId: number) => ['employees', 'assets', employeeId] as const,
  },
  assets: {
    all: ['assets'] as const,
    lists: () => ['assets', 'list'] as const,
    list: (params: AssetListParams) => ['assets', 'list', params] as const,
    meta: () => ['assets', 'meta'] as const,
    details: () => ['assets', 'detail'] as const,
    detail: (assetId: number) => ['assets', 'detail', assetId] as const,
    history: (assetId: number) => ['assets', 'history', assetId] as const,
  },
  subscriptions: {
    all: ['subscriptions'] as const,
    lists: () => ['subscriptions', 'list'] as const,
    list: (params: SubscriptionListParams) => ['subscriptions', 'list', params] as const,
    totals: (params?: Omit<SubscriptionListParams, 'page' | 'page_size' | 'sort' | 'order'>) =>
      params
        ? (['subscriptions', 'totals', params] as const)
        : (['subscriptions', 'totals'] as const),
    meta: () => ['subscriptions', 'meta'] as const,
    details: () => ['subscriptions', 'detail'] as const,
    detail: (subscriptionId: number) => ['subscriptions', 'detail', subscriptionId] as const,
    history: (subscriptionId: number) => ['subscriptions', 'history', subscriptionId] as const,
  },
};

export function invalidateSubscriptionQueries(
  queryClient: QueryClient,
  subscriptionId?: number,
): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.subscriptions.lists() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.subscriptions.totals() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.subscriptions.meta() });
  if (subscriptionId !== undefined) {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.subscriptions.detail(subscriptionId),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.subscriptions.history(subscriptionId),
    });
  }
  void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
}

export interface InvalidateAssetOptions {
  assetId?: number;
  employeeIds?: Array<number | null | undefined>;
}

/**
 * Invalidates asset list/detail queries along with affected employee asset views and dashboard metrics.
 */
export function invalidateAssetQueries(
  queryClient: QueryClient,
  { assetId, employeeIds = [] }: InvalidateAssetOptions = {},
): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.assets.lists() });
  if (assetId !== undefined) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.assets.detail(assetId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.assets.history(assetId) });
  }

  void queryClient.invalidateQueries({ queryKey: queryKeys.employees.lists() });
  const uniqueEmployeeIds = new Set(
    employeeIds.filter((id): id is number => typeof id === 'number' && id > 0),
  );
  if (uniqueEmployeeIds.size > 0) {
    for (const employeeId of uniqueEmployeeIds) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.employees.detail(employeeId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.employees.assets(employeeId) });
    }
  } else {
    void queryClient.invalidateQueries({ queryKey: queryKeys.employees.details() });
  }

  void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
}
