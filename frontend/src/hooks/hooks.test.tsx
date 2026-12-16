import { act, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastContext, type ToastContextValue } from '@/components/ui/toast-context';
import { ApiError } from '@/lib/api';
import { useCsvExport } from './useCsvExport';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';
import { useUrlFilters } from './useUrlFilters';

describe('useCsvExport', () => {
  it('shows its loading state and reports a successful download', async () => {
    let resolveDownload: (() => void) | undefined;
    let downloadPromise: Promise<void> | undefined;
    const toast = {
      showToast: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
    } satisfies ToastContextValue;
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <ToastContext.Provider value={toast}>{children}</ToastContext.Provider>
    );
    const { result } = renderHook(() => useCsvExport(), { wrapper });

    act(() => {
      downloadPromise = result.current.download(
        () =>
          new Promise<void>((resolve) => {
            resolveDownload = resolve;
          }),
        'Assets',
      );
    });
    expect(result.current.isDownloading).toBe(true);
    const ignoredAction = vi.fn(async () => undefined);
    act(() => {
      void result.current.download(ignoredAction, 'Skipped');
    });
    expect(ignoredAction).not.toHaveBeenCalled();

    await act(async () => {
      resolveDownload?.();
      await downloadPromise;
    });
    expect(result.current.isDownloading).toBe(false);
    expect(toast.success).toHaveBeenCalledWith('Assets CSV downloaded.');
  });

  it('shows the API error details and always resets its loading state', async () => {
    const toast = {
      showToast: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
    } satisfies ToastContextValue;
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <ToastContext.Provider value={toast}>{children}</ToastContext.Provider>
    );
    const { result } = renderHook(() => useCsvExport(), { wrapper });

    await act(async () => {
      await result.current.download(async () => {
        throw new ApiError({ status: 503, code: 'unavailable', message: 'Export unavailable' });
      }, 'Assets');
    });

    expect(result.current.isDownloading).toBe(false);
    expect(toast.error).toHaveBeenCalledWith('Assets export failed', 'Export unavailable');
  });

  it('shows a safe fallback message for non-API failures', async () => {
    const toast = {
      showToast: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
    } satisfies ToastContextValue;
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <ToastContext.Provider value={toast}>{children}</ToastContext.Provider>
    );
    const { result } = renderHook(() => useCsvExport(), { wrapper });

    await act(async () => {
      await result.current.download(async () => {
        throw new Error('Unexpected failure');
      }, 'Assets');
    });

    expect(toast.error).toHaveBeenCalledWith(
      'Assets export failed',
      'The CSV could not be downloaded. Try again.',
    );
  });
});

describe('useUrlFilters', () => {
  it('validates URL state and updates search, filters, sort, pagination, and reset', async () => {
    function FilterProbe() {
      const filters = useUrlFilters({
        filters: { status: 'Active' },
        defaultSort: 'name',
        defaultOrder: 'asc',
        defaultPageSize: 25,
      });
      const location = useLocation();
      return (
        <>
          <output data-testid="filter-state">
            {JSON.stringify({ ...filters, setSearch: undefined, setFilter: undefined })}
          </output>
          <output data-testid="location">{location.search}</output>
          <button onClick={() => filters.setSearch('  Finance  ')}>Search</button>
          <button onClick={() => filters.setFilter('status', 'Inactive')}>Filter</button>
          <button onClick={() => filters.setSort('name', 'desc')}>Sort</button>
          <button onClick={() => filters.setPage(3)}>Page</button>
          <button onClick={() => filters.setPageSize(50)}>Page size</button>
          <button onClick={filters.clearFilters}>Clear</button>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={['/employees?page=0&page_size=500&status=Inactive&q=']}>
        <FilterProbe />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('filter-state')).toHaveTextContent('"page":1');
    expect(screen.getByTestId('filter-state')).toHaveTextContent('"pageSize":25');
    expect(screen.getByTestId('filter-state')).toHaveTextContent('"hasActiveFilters":true');

    await act(async () => screen.getByRole('button', { name: 'Search' }).click());
    expect(screen.getByTestId('location')).toHaveTextContent('q=++Finance++');
    expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
  });

  it('applies filter, sorting, page, page size, and clear actions to the active router', async () => {
    function FilterProbe() {
      const filters = useUrlFilters({ filters: { status: 'Active' } });
      const location = useLocation();
      return (
        <>
          <output data-testid="location">{location.search}</output>
          <button onClick={() => filters.setFilter('status', 'Inactive')}>Filter</button>
          <button onClick={() => filters.setSort('name', 'desc')}>Sort</button>
          <button onClick={() => filters.setPage(3)}>Page</button>
          <button onClick={() => filters.setPageSize(50)}>Page size</button>
          <button onClick={filters.clearFilters}>Clear</button>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={['/employees?q=Aria&page=2']}>
        <FilterProbe />
      </MemoryRouter>,
    );
    await act(async () => screen.getByRole('button', { name: 'Filter' }).click());
    expect(screen.getByTestId('location')).toHaveTextContent('status=Inactive');
    await act(async () => screen.getByRole('button', { name: 'Sort' }).click());
    expect(screen.getByTestId('location')).toHaveTextContent('sort=name');
    await act(async () => screen.getByRole('button', { name: 'Page' }).click());
    expect(screen.getByTestId('location')).toHaveTextContent('page=3');
    await act(async () => screen.getByRole('button', { name: 'Page size' }).click());
    expect(screen.getByTestId('location')).toHaveTextContent('page_size=50');
    await act(async () => screen.getByRole('button', { name: 'Clear' }).click());
    expect(screen.getByTestId('location')).not.toHaveTextContent('q=');
    expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
    expect(screen.getByTestId('location')).not.toHaveTextContent('status=');
  });
});

describe('useUnsavedChangesGuard', () => {
  it('guards navigation while dirty and proceeds after confirmation', async () => {
    function GuardProbe() {
      const guard = useUnsavedChangesGuard(true);
      const location = useLocation();
      return (
        <>
          <output data-testid="path">{location.pathname}</output>
          <output data-testid="confirm">{String(guard.confirmOpen)}</output>
          <button onClick={() => guard.requestNavigation('/next')}>Request</button>
          <button onClick={guard.confirmLeave}>Confirm</button>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={['/current']}>
        <GuardProbe />
      </MemoryRouter>,
    );
    await act(async () => screen.getByRole('button', { name: 'Request' }).click());
    expect(screen.getByTestId('confirm')).toHaveTextContent('true');
    expect(screen.getByTestId('path')).toHaveTextContent('/current');
    await act(async () => screen.getByRole('button', { name: 'Confirm' }).click());
    expect(screen.getByTestId('path')).toHaveTextContent('/next');
    expect(screen.getByTestId('confirm')).toHaveTextContent('false');
  });

  it('allows clean navigation and supports confirm without a pending destination', async () => {
    function GuardProbe() {
      const guard = useUnsavedChangesGuard(false);
      const location = useLocation();
      return (
        <>
          <output data-testid="path">{location.pathname}</output>
          <output data-testid="confirm">{String(guard.confirmOpen)}</output>
          <button onClick={() => guard.requestNavigation('/clean-destination')}>Request</button>
          <button onClick={guard.confirmLeave}>Confirm</button>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={['/current']}>
        <GuardProbe />
      </MemoryRouter>,
    );
    await act(async () => screen.getByRole('button', { name: 'Request' }).click());
    expect(screen.getByTestId('path')).toHaveTextContent('/clean-destination');
    await act(async () => screen.getByRole('button', { name: 'Confirm' }).click());
    expect(screen.getByTestId('confirm')).toHaveTextContent('false');
  });

  it('sets the beforeunload guard while dirty and removes it when clean', () => {
    function GuardProbe({ dirty }: { dirty: boolean }) {
      useUnsavedChangesGuard(dirty);
      return <output>guard mounted</output>;
    }

    const { rerender } = render(
      <MemoryRouter>
        <GuardProbe dirty />
      </MemoryRouter>,
    );
    const dirtyEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirtyEvent);
    expect(dirtyEvent.defaultPrevented).toBe(true);

    rerender(
      <MemoryRouter>
        <GuardProbe dirty={false} />
      </MemoryRouter>,
    );
    const cleanEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cleanEvent);
    expect(cleanEvent.defaultPrevented).toBe(false);
  });

  it('blocks internal links and allows same, hash, external, new-tab, and download links', async () => {
    function GuardProbe() {
      const guard = useUnsavedChangesGuard(true);
      const location = useLocation();
      return (
        <>
          <output data-testid="path">{location.pathname}</output>
          <output data-testid="confirm">{String(guard.confirmOpen)}</output>
          <a href="/current">same route</a>
          <a href="#section">hash link</a>
          <a href="https://example.test/out">external link</a>
          <a href="/new-tab" target="_blank">
            new tab
          </a>
          <a href="/download" download>
            download file
          </a>
          <a href="/next?tab=details#history" data-testid="internal-link">
            internal link
          </a>
          <button data-testid="confirm-leave" onClick={guard.confirmLeave}>
            Confirm
          </button>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={['/current']}>
        <GuardProbe />
      </MemoryRouter>,
    );
    const unguardedLinks = [
      screen.getByRole('link', { name: 'same route' }),
      screen.getByRole('link', { name: 'hash link' }),
      screen.getByRole('link', { name: 'external link' }),
      screen.getByRole('link', { name: 'new tab' }),
      screen.getByRole('link', { name: 'download file' }),
    ];
    for (const link of unguardedLinks) {
      link.addEventListener('click', (event) => event.preventDefault(), { once: true });
      await act(async () => {
        link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      });
      expect(screen.getByTestId('confirm')).toHaveTextContent('false');
    }

    await act(async () => {
      screen
        .getByTestId('internal-link')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(screen.getByTestId('confirm')).toHaveTextContent('true');
    expect(screen.getByTestId('path')).toHaveTextContent('/current');
    await act(async () => screen.getByTestId('confirm-leave').click());
    expect(screen.getByTestId('path')).toHaveTextContent('/next');
  });

  it('ignores modified, non-primary, already-handled, and non-link clicks', async () => {
    function GuardProbe() {
      const guard = useUnsavedChangesGuard(true);
      return (
        <>
          <output data-testid="confirm">{String(guard.confirmOpen)}</output>
          <a href="/next" data-testid="link">
            next
          </a>
          <div data-testid="plain">plain target</div>
        </>
      );
    }

    render(
      <MemoryRouter initialEntries={['/current']}>
        <GuardProbe />
      </MemoryRouter>,
    );
    const link = screen.getByTestId('link');
    const ignoredEvents = [
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 1 }),
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }),
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, shiftKey: true }),
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, altKey: true }),
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true }),
    ];
    for (const event of ignoredEvents) {
      await act(async () => link.dispatchEvent(event));
      expect(screen.getByTestId('confirm')).toHaveTextContent('false');
    }

    await act(async () => {
      screen
        .getByTestId('plain')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    });
    expect(screen.getByTestId('confirm')).toHaveTextContent('false');
    await act(async () => {
      document.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
      );
    });
    expect(screen.getByTestId('confirm')).toHaveTextContent('false');

    const handledClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    handledClick.preventDefault();
    await act(async () => link.dispatchEvent(handledClick));
    expect(screen.getByTestId('confirm')).toHaveTextContent('false');
  });
});
