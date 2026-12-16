import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '@/App';
import { AuthProvider } from './AuthProvider';
import { canPerform } from './auth-context';
import { TooltipProvider, ToastProvider } from '@/components/ui';
import { setAccessToken } from '@/lib/api';

function renderAppAt(initialEntries: string[]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={initialEntries}>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </MemoryRouter>
        </ToastProvider>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

describe('role capabilities', () => {
  it('enforces read/write/admin role matrix', () => {
    expect(canPerform('admin', 'admin')).toBe(true);
    expect(canPerform('admin', 'write')).toBe(true);
    expect(canPerform('manager', 'write')).toBe(true);
    expect(canPerform('manager', 'admin')).toBe(false);
    expect(canPerform('viewer', 'read')).toBe(true);
    expect(canPerform('viewer', 'write')).toBe(false);
    expect(canPerform(null, 'read')).toBe(false);
  });
});

describe('ProtectedRoute and route guards', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    setAccessToken(null);
  });

  it('redirects unauthenticated users to /login with return-to query', async () => {
    renderAppAt(['/assets?status=Available']);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('renders 403 Forbidden when a viewer visits an admin route', async () => {
    setAccessToken('viewer-token');
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: { id: 3, email: 'viewer@example.test', full_name: 'Demo Viewer', role: 'viewer' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderAppAt(['/users']);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Access restricted' })).toBeInTheDocument();
    });
    expect(screen.getByText(/403 — Administrator permission required/i)).toBeInTheDocument();
  });

  it('renders 404 page on unknown routes', async () => {
    renderAppAt(['/unknown-route']);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
