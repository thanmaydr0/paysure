import { apiDownload, apiRequest } from '@/lib/api';
import type {
  ApiEnvelope,
  Asset,
  Employee,
  EmployeeCreateRequest,
  EmployeeDetail,
  EmployeeListParams,
  EmployeeUpdateRequest,
} from '@/types/api';

export const employeesApi = {
  list(params: EmployeeListParams = {}, signal?: AbortSignal): Promise<ApiEnvelope<Employee[]>> {
    return apiRequest<Employee[]>('/employees', {
      method: 'GET',
      query: { ...params },
      signal,
    });
  },

  departments(signal?: AbortSignal): Promise<ApiEnvelope<string[]>> {
    return apiRequest<string[]>('/employees/departments', {
      method: 'GET',
      signal,
    });
  },

  get(employeeId: number, signal?: AbortSignal): Promise<ApiEnvelope<EmployeeDetail>> {
    return apiRequest<EmployeeDetail>(`/employees/${employeeId}`, {
      method: 'GET',
      signal,
    });
  },

  create(payload: EmployeeCreateRequest, signal?: AbortSignal): Promise<ApiEnvelope<Employee>> {
    return apiRequest<Employee>('/employees', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  update(
    employeeId: number,
    payload: EmployeeUpdateRequest,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<Employee>> {
    return apiRequest<Employee>(`/employees/${employeeId}`, {
      method: 'PATCH',
      body: payload,
      signal,
    });
  },

  listAssets(employeeId: number, signal?: AbortSignal): Promise<ApiEnvelope<Asset[]>> {
    return apiRequest<Asset[]>(`/employees/${employeeId}/assets`, {
      method: 'GET',
      signal,
    });
  },

  exportCsv(
    query: Record<string, string | number | boolean | undefined | null>,
    signal?: AbortSignal,
  ): Promise<void> {
    return apiDownload('/exports/employees.csv', 'employees.csv', signal, query);
  },
};
