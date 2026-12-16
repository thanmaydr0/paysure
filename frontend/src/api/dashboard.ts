import { apiRequest } from '@/lib/api';
import type {
  ApiEnvelope,
  DashboardExpenses,
  DashboardSummary,
  HealthStatus,
  RecommendationItem,
  UpcomingRenewalsResponse,
  WarrantyExpiriesResponse,
} from '@/types/api';

export const dashboardApi = {
  summary(signal?: AbortSignal): Promise<ApiEnvelope<DashboardSummary>> {
    return apiRequest<DashboardSummary>('/dashboard/summary', { method: 'GET', signal });
  },

  expenses(signal?: AbortSignal): Promise<ApiEnvelope<DashboardExpenses>> {
    return apiRequest<DashboardExpenses>('/dashboard/expenses', { method: 'GET', signal });
  },

  upcomingRenewals(
    days = 30,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<UpcomingRenewalsResponse>> {
    return apiRequest<UpcomingRenewalsResponse>('/dashboard/upcoming-renewals', {
      method: 'GET',
      query: { days },
      signal,
    });
  },

  warrantyExpiries(
    days = 30,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<WarrantyExpiriesResponse>> {
    return apiRequest<WarrantyExpiriesResponse>('/dashboard/warranty-expiries', {
      method: 'GET',
      query: { days },
      signal,
    });
  },

  recommendations(signal?: AbortSignal): Promise<ApiEnvelope<RecommendationItem[]>> {
    return apiRequest<RecommendationItem[]>('/dashboard/recommendations', {
      method: 'GET',
      signal,
    });
  },

  health(signal?: AbortSignal): Promise<ApiEnvelope<HealthStatus>> {
    return apiRequest<HealthStatus>('/health', { method: 'GET', signal });
  },

  databaseHealth(signal?: AbortSignal): Promise<ApiEnvelope<HealthStatus>> {
    return apiRequest<HealthStatus>('/health/db', { method: 'GET', signal });
  },
};
