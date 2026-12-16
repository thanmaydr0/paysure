import { apiRequest } from '@/lib/api';
import type {
  ApiEnvelope,
  ReminderLogItem,
  ReminderRunResult,
  ReminderSettings,
} from '@/types/api';

export const remindersApi = {
  settings(signal?: AbortSignal): Promise<ApiEnvelope<ReminderSettings>> {
    return apiRequest<ReminderSettings>('/reminders/settings', { method: 'GET', signal });
  },

  updateSettings(
    payload: ReminderSettings,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<ReminderSettings>> {
    return apiRequest<ReminderSettings>('/reminders/settings', {
      method: 'PUT',
      body: payload,
      signal,
    });
  },

  sendTest(signal?: AbortSignal): Promise<ApiEnvelope<{ sent: boolean; recipient: string }>> {
    return apiRequest<{ sent: boolean; recipient: string }>('/reminders/test', {
      method: 'POST',
      body: {},
      signal,
    });
  },

  run(signal?: AbortSignal): Promise<ApiEnvelope<ReminderRunResult>> {
    return apiRequest<ReminderRunResult>('/reminders/run', {
      method: 'POST',
      body: {},
      signal,
    });
  },

  log(
    page: number,
    pageSize: number,
    status?: ReminderLogItem['status'],
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<ReminderLogItem[]>> {
    return apiRequest<ReminderLogItem[]>('/reminders/log', {
      method: 'GET',
      query: { page, page_size: pageSize, status },
      signal,
    });
  },
};
