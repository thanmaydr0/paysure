import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  COLD_START_THRESHOLD_MS,
  apiRequest,
  getAccessToken,
  getApiBaseUrl,
  getColdStartSnapshot,
  getRuntimeConfigValue,
  resetColdStartState,
  setAccessToken,
  setUnauthorizedHandler,
} from './api';

describe('apiRequest', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken(null);
    setUnauthorizedHandler(null);
    resetColdStartState();
  });

  afterEach(() => {
    delete window.__APP_CONFIG__;
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('prefers window.__APP_CONFIG__ over import.meta.env and falls back cleanly', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://build.example.com/');
    expect(getApiBaseUrl()).toBe('https://build.example.com');

    window.__APP_CONFIG__ = {
      VITE_API_BASE_URL: ' https://runtime.example.com/ ',
      VITE_SHOW_DEMO_HINT: 'true',
    };
    expect(getApiBaseUrl()).toBe('https://runtime.example.com');
    expect(getRuntimeConfigValue('VITE_SHOW_DEMO_HINT')).toBe('true');

    window.__APP_CONFIG__ = { VITE_API_BASE_URL: '   ' };
    expect(getApiBaseUrl()).toBe('https://build.example.com');
  });

  it('sends bearer token and unwraps success envelope', async () => {
    setAccessToken('jwt-token-123');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: { id: 1, email: 'admin@example.test' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await apiRequest<{ id: number; email: string }>('/auth/me');
    expect(result.data.email).toBe('admin@example.test');
    const [, init] = fetchMock.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer jwt-token-123');
  });

  it('parses API error envelope into typed ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'validation_error',
            message: 'Request validation failed',
            details: [
              { field: 'purchase_price', message: 'Purchase price must be greater than zero' },
            ],
          },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(apiRequest('/assets', { method: 'POST', body: {} })).rejects.toMatchObject({
      name: 'ApiError',
      status: 422,
      code: 'validation_error',
      message: 'Request validation failed',
    });
  });

  it('clears session and invokes unauthorized handler on 401', async () => {
    setAccessToken('expired-token');
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'invalid_token',
            message: 'The access token is invalid or expired',
            details: [],
          },
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(apiRequest('/employees')).rejects.toBeInstanceOf(ApiError);
    expect(getAccessToken()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('retries idempotent GET once on network failure and succeeds', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(
      new Response(JSON.stringify({ data: ['Engineering'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const result = await apiRequest<string[]>('/employees/departments');
    expect(result.data).toEqual(['Engineering']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not retry non-idempotent POST requests on network failure', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(apiRequest('/employees', { method: 'POST', body: {} })).rejects.toMatchObject({
      code: 'network_error',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('propagates AbortError without retrying when aborted on unmount', async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(() => {
      controller.abort();
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    });

    await expect(apiRequest('/employees', { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('marks cold-start banner active after 4s and clears when settled', async () => {
    vi.useFakeTimers();
    let resolveFetch!: (value: Response) => void;
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const promise = apiRequest<{ status: string }>('/health');
    expect(getColdStartSnapshot()).toBe(false);

    await vi.advanceTimersByTimeAsync(COLD_START_THRESHOLD_MS + 50);
    expect(getColdStartSnapshot()).toBe(true);

    resolveFetch(
      new Response(JSON.stringify({ data: { status: 'ok' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await promise;
    expect(getColdStartSnapshot()).toBe(false);
  });
});
