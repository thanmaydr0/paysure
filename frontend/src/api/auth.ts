import { apiRequest } from '@/lib/api';
import type {
  AdminUser,
  ApiEnvelope,
  AuthUser,
  ChangePasswordRequest,
  LoginRequest,
  LoginResult,
  UserCreateRequest,
  UserListParams,
  UserPatchRequest,
} from '@/types/api';

export const authApi = {
  login(payload: LoginRequest, signal?: AbortSignal): Promise<ApiEnvelope<LoginResult>> {
    return apiRequest<LoginResult>('/auth/login', {
      method: 'POST',
      body: payload,
      signal,
      skipAuthRedirect: true,
    });
  },

  me(signal?: AbortSignal): Promise<ApiEnvelope<AuthUser>> {
    return apiRequest<AuthUser>('/auth/me', {
      method: 'GET',
      signal,
      skipAuthRedirect: true,
    });
  },

  changePassword(
    payload: ChangePasswordRequest,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<{ message: string }>> {
    return apiRequest<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  listUsers(params: UserListParams = {}, signal?: AbortSignal): Promise<ApiEnvelope<AdminUser[]>> {
    return apiRequest<AdminUser[]>('/users', {
      method: 'GET',
      query: { ...params },
      signal,
    });
  },

  createUser(payload: UserCreateRequest, signal?: AbortSignal): Promise<ApiEnvelope<AdminUser>> {
    return apiRequest<AdminUser>('/users', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  updateUser(
    userId: number,
    payload: UserPatchRequest,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<AdminUser>> {
    return apiRequest<AdminUser>(`/users/${userId}`, {
      method: 'PATCH',
      body: payload,
      signal,
    });
  },
};
