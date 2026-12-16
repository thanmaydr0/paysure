import { useSyncExternalStore } from 'react';
import type { ApiEnvelope, ApiErrorDetail, ApiErrorEnvelope } from '@/types/api';

const TOKEN_STORAGE_KEY = 'paysure.access_token';
const DEFAULT_BASE_URL = 'http://localhost:8000';
export const COLD_START_THRESHOLD_MS = 4000;

let inMemoryToken: string | null = null;
let unauthorizedHandler: ((returnTo: string) => void) | null = null;

function readStorageToken(): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    return null;
  }
  return null;
}

export function getAccessToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  const stored = readStorageToken();
  inMemoryToken = stored;
  return stored;
}

export function setAccessToken(token: string | null): void {
  inMemoryToken = token;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (token) {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage quota / privacy mode errors; memory token still holds session
  }
}

export function setUnauthorizedHandler(handler: ((returnTo: string) => void) | null): void {
  unauthorizedHandler = handler;
}

export function getRuntimeConfigValue(
  key: 'VITE_API_BASE_URL' | 'VITE_SHOW_DEMO_HINT',
): string | undefined {
  if (typeof window !== 'undefined') {
    const runtimeValue = window.__APP_CONFIG__?.[key]?.trim();
    if (runtimeValue && runtimeValue.length > 0) {
      return runtimeValue;
    }
  }
  const buildValue = import.meta.env[key]?.trim();
  return buildValue && buildValue.length > 0 ? buildValue : undefined;
}

export function getApiBaseUrl(): string {
  const base = getRuntimeConfigValue('VITE_API_BASE_URL') ?? DEFAULT_BASE_URL;
  return base.replace(/\/+$/, '');
}

export class ApiError extends Error {
  readonly code: string;
  readonly details: ApiErrorDetail[];
  readonly status: number;

  constructor(params: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
    status: number;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.code = params.code;
    this.details = params.details ?? [];
    this.status = params.status;
  }

  fieldError(field: string): string | undefined {
    return this.details.find((item) => item.field === field)?.message;
  }
}

/* Cold-start tracking for requests pending > 4 seconds */
let activeSlowRequests = 0;
const coldStartListeners = new Set<() => void>();

function notifyColdStart(): void {
  coldStartListeners.forEach((listener) => listener());
}

export function subscribeColdStart(listener: () => void): () => void {
  coldStartListeners.add(listener);
  return () => coldStartListeners.delete(listener);
}

export function getColdStartSnapshot(): boolean {
  return activeSlowRequests > 0;
}

export function useColdStartBanner(): boolean {
  return useSyncExternalStore(subscribeColdStart, getColdStartSnapshot, () => false);
}

export function resetColdStartState(): void {
  activeSlowRequests = 0;
  notifyColdStart();
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function parseErrorEnvelope(response: Response): Promise<ApiError> {
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      const payload = (await response.json()) as Partial<ApiErrorEnvelope>;
      if (payload && typeof payload === 'object' && payload.error) {
        return new ApiError({
          status: response.status,
          code: payload.error.code || 'request_failed',
          message: payload.error.message || 'The request could not be completed.',
          details: Array.isArray(payload.error.details) ? payload.error.details : [],
        });
      }
    } catch {
      // Fall through to generic status error
    }
  }
  return new ApiError({
    status: response.status,
    code: response.status >= 500 ? 'server_error' : 'request_failed',
    message:
      response.status >= 500
        ? 'The server returned an unexpected error. Try again shortly.'
        : 'The request could not be completed.',
    details: [],
  });
}

function handleUnauthorized(path: string, skipAuthRedirect?: boolean): void {
  if (skipAuthRedirect || path.startsWith('/auth/login')) {
    return;
  }
  setAccessToken(null);
  if (typeof window === 'undefined') return;
  const currentPath = `${window.location.pathname}${window.location.search}`;
  if (window.location.pathname === '/login') return;
  if (unauthorizedHandler) {
    unauthorizedHandler(currentPath);
  } else {
    const encoded = encodeURIComponent(currentPath);
    window.location.assign(`/login?next=${encoded}`);
  }
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  skipAuthRedirect?: boolean;
  idempotencyKey?: string;
}

export function buildQueryString(
  query?: Record<string, string | number | boolean | undefined | null>,
): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value));
    }
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<ApiEnvelope<T>> {
  const { body, query, skipAuthRedirect, idempotencyKey, headers: rawHeaders, ...init } = options;
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(rawHeaders);

  const token = getAccessToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (idempotencyKey) {
    headers.set('Idempotency-Key', idempotencyKey);
  }

  let serializedBody: BodyInit | undefined;
  if (body !== undefined) {
    if (body instanceof FormData || typeof body === 'string') {
      serializedBody = body;
    } else {
      serializedBody = JSON.stringify(body);
      if (!headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
    }
  }

  const url = `${getApiBaseUrl()}${path}${buildQueryString(query)}`;
  const isIdempotentGet = method === 'GET' || method === 'HEAD';
  const maxAttempts = isIdempotentGet ? 2 : 1;

  let markedSlow = false;
  const slowTimer = setTimeout(() => {
    markedSlow = true;
    activeSlowRequests += 1;
    notifyColdStart();
  }, COLD_START_THRESHOLD_MS);

  try {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const response = await fetch(url, {
          ...init,
          method,
          headers,
          body: serializedBody,
        });

        if (response.status === 204) {
          return { data: undefined as T };
        }

        if (!response.ok) {
          const apiError = await parseErrorEnvelope(response);
          if (response.status === 401) {
            handleUnauthorized(path, skipAuthRedirect);
          }
          throw apiError;
        }

        return (await response.json()) as ApiEnvelope<T>;
      } catch (error) {
        if (isAbortError(error) || error instanceof ApiError) {
          throw error;
        }
        lastError = error;
        if (attempt < maxAttempts) {
          await sleepAbortable(250, init.signal ?? undefined);
          continue;
        }
      }
    }

    throw new ApiError({
      status: 0,
      code: 'network_error',
      message: 'Unable to reach the server. Check your connection and try again.',
      details: lastError instanceof Error ? [{ field: 'request', message: lastError.message }] : [],
    });
  } finally {
    clearTimeout(slowTimer);
    if (markedSlow) {
      activeSlowRequests = Math.max(0, activeSlowRequests - 1);
      notifyColdStart();
    }
  }
}

export async function apiDownload(
  path: string,
  fallbackFilename: string,
  signal?: AbortSignal,
  query?: Record<string, string | number | boolean | undefined | null>,
): Promise<void> {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(`${getApiBaseUrl()}${path}${buildQueryString(query)}`, {
    headers,
    signal,
  });
  if (!response.ok) {
    const apiError = await parseErrorEnvelope(response);
    if (response.status === 401) {
      handleUnauthorized(path);
    }
    throw apiError;
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    const filename = parseDownloadFilename(
      response.headers.get('Content-Disposition'),
      fallbackFilename,
    );
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export async function apiFetchBlob(
  path: string,
  query?: Record<string, string | number | boolean | undefined | null>,
  signal?: AbortSignal,
): Promise<{ blob: Blob; contentType: string }> {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${getApiBaseUrl()}${path}${buildQueryString(query)}`, {
    headers,
    signal,
  });
  if (!response.ok) {
    const apiError = await parseErrorEnvelope(response);
    if (response.status === 401) handleUnauthorized(path);
    throw apiError;
  }
  return {
    blob: await response.blob(),
    contentType: response.headers.get('content-type') ?? '',
  };
}

export function openPdfInWindow(pdfWindow: Window, blob: Blob): void {
  const objectUrl = URL.createObjectURL(blob);
  const pdfDocument = pdfWindow.document;
  pdfDocument.title = 'Printable PDF';
  pdfDocument.documentElement.style.height = '100%';
  pdfDocument.body.replaceChildren();
  pdfDocument.body.style.height = '100%';
  pdfDocument.body.style.margin = '0';

  const pdfEmbed = pdfDocument.createElement('embed');
  pdfEmbed.type = 'application/pdf';
  pdfEmbed.src = objectUrl;
  pdfEmbed.setAttribute('aria-label', 'PDF document');
  pdfEmbed.style.display = 'block';
  pdfEmbed.style.width = '100%';
  pdfEmbed.style.height = '100%';
  pdfDocument.body.append(pdfEmbed);

  pdfWindow.addEventListener('pagehide', () => URL.revokeObjectURL(objectUrl), { once: true });
}

function parseDownloadFilename(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const encodedFilename = disposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  if (encodedFilename) {
    try {
      return decodeURIComponent(encodedFilename.replace(/^"|"$/g, ''));
    } catch {
      return fallback;
    }
  }
  const filename = disposition.match(/filename\s*=\s*"?([^";]+)"?/i)?.[1]?.trim();
  return filename || fallback;
}
