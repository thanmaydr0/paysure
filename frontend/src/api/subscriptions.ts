import { apiDownload, apiRequest } from '@/lib/api';
import type {
  ApiEnvelope,
  Subscription,
  SubscriptionCreateRequest,
  SubscriptionDetail,
  SubscriptionListParams,
  SubscriptionMeta,
  SubscriptionRenewalHistory,
  SubscriptionRenewalResult,
  SubscriptionTotals,
  SubscriptionUpdateRequest,
} from '@/types/api';

export const subscriptionsApi = {
  list(
    params: SubscriptionListParams = {},
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<Subscription[]>> {
    return apiRequest<Subscription[]>('/subscriptions', {
      method: 'GET',
      query: { ...params },
      signal,
    });
  },

  totals(
    params: Omit<SubscriptionListParams, 'page' | 'page_size' | 'sort' | 'order'> = {},
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<SubscriptionTotals>> {
    return apiRequest<SubscriptionTotals>('/subscriptions/totals', {
      method: 'GET',
      query: { ...params },
      signal,
    });
  },

  meta(signal?: AbortSignal): Promise<ApiEnvelope<SubscriptionMeta>> {
    return apiRequest<SubscriptionMeta>('/subscriptions/meta', {
      method: 'GET',
      signal,
    });
  },

  get(subscriptionId: number, signal?: AbortSignal): Promise<ApiEnvelope<SubscriptionDetail>> {
    return apiRequest<SubscriptionDetail>(`/subscriptions/${subscriptionId}`, {
      method: 'GET',
      signal,
    });
  },

  create(
    payload: SubscriptionCreateRequest,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<Subscription>> {
    return apiRequest<Subscription>('/subscriptions', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  update(
    subscriptionId: number,
    payload: SubscriptionUpdateRequest,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<Subscription>> {
    return apiRequest<Subscription>(`/subscriptions/${subscriptionId}`, {
      method: 'PATCH',
      body: payload,
      signal,
    });
  },

  renew(
    subscriptionId: number,
    idempotencyKey?: string,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<SubscriptionRenewalResult>> {
    return apiRequest<SubscriptionRenewalResult>(`/subscriptions/${subscriptionId}/renew`, {
      method: 'POST',
      idempotencyKey,
      signal,
    });
  },

  history(
    subscriptionId: number,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<SubscriptionRenewalHistory[]>> {
    return apiRequest<SubscriptionRenewalHistory[]>(`/subscriptions/${subscriptionId}/history`, {
      method: 'GET',
      signal,
    });
  },

  exportCsv(
    query: Record<string, string | number | boolean | undefined | null>,
    signal?: AbortSignal,
  ): Promise<void> {
    return apiDownload('/exports/subscriptions.csv', 'subscriptions.csv', signal, query);
  },
};
