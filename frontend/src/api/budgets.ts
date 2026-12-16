import { apiRequest } from '@/lib/api';
import type {
  ApiEnvelope,
  BudgetComparisonResult,
  DefaultBudgetRecord,
  MonthlyBudgetRecord,
} from '@/types/api';

export const budgetsApi = {
  list(signal?: AbortSignal): Promise<ApiEnvelope<MonthlyBudgetRecord[]>> {
    return apiRequest<MonthlyBudgetRecord[]>('/budgets', { method: 'GET', signal });
  },

  current(signal?: AbortSignal): Promise<ApiEnvelope<MonthlyBudgetRecord>> {
    return apiRequest<MonthlyBudgetRecord>('/budgets/current', { method: 'GET', signal });
  },

  comparison(months = 12, signal?: AbortSignal): Promise<ApiEnvelope<BudgetComparisonResult>> {
    return apiRequest<BudgetComparisonResult>('/budgets/comparison', {
      method: 'GET',
      query: { months },
      signal,
    });
  },

  default(signal?: AbortSignal): Promise<ApiEnvelope<DefaultBudgetRecord>> {
    return apiRequest<DefaultBudgetRecord>('/budgets/default', { method: 'GET', signal });
  },

  updateMonth(
    month: string,
    amount: string,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<MonthlyBudgetRecord>> {
    return apiRequest<MonthlyBudgetRecord>(`/budgets/${month}`, {
      method: 'PUT',
      body: { amount },
      signal,
    });
  },

  updateDefault(amount: string, signal?: AbortSignal): Promise<ApiEnvelope<DefaultBudgetRecord>> {
    return apiRequest<DefaultBudgetRecord>('/budgets/default', {
      method: 'PUT',
      body: { amount },
      signal,
    });
  },
};
