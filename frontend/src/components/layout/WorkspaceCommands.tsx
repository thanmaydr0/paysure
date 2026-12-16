import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { assetsApi, employeesApi, subscriptionsApi } from '@/api';
import { Button, Dialog, Input } from '@/components/ui';
import type { Asset, Employee, Subscription } from '@/types/api';

interface SearchHit {
  kind: 'Assets' | 'Employees' | 'Subscriptions';
  id: number;
  title: string;
  subtitle: string;
  path: string;
}

export function WorkspaceCommands() {
  const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    function handleShortcuts(event: KeyboardEvent) {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
        setHelpOpen(false);
        return;
      }
      if (!typing && event.key === '?' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setHelpOpen(true);
      }
    }
    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, []);

  const assetsQuery = useQuery({
    queryKey: ['command-search', 'assets', debouncedQuery],
    queryFn: ({ signal }) => assetsApi.list({ q: debouncedQuery, page: 1, page_size: 5 }, signal),
    enabled: searchOpen && debouncedQuery.length > 0,
  });
  const employeesQuery = useQuery({
    queryKey: ['command-search', 'employees', debouncedQuery],
    queryFn: ({ signal }) =>
      employeesApi.list({ q: debouncedQuery, page: 1, page_size: 5 }, signal),
    enabled: searchOpen && debouncedQuery.length > 0,
  });
  const subscriptionsQuery = useQuery({
    queryKey: ['command-search', 'subscriptions', debouncedQuery],
    queryFn: ({ signal }) =>
      subscriptionsApi.list({ q: debouncedQuery, page: 1, page_size: 5 }, signal),
    enabled: searchOpen && debouncedQuery.length > 0,
  });

  const groups: Array<{ kind: SearchHit['kind']; hits: SearchHit[] }> = useMemo(() => {
    const assets = (assetsQuery.data?.data ?? []).map((asset: Asset) => ({
      kind: 'Assets' as const,
      id: asset.id,
      title: asset.asset_name,
      subtitle: `${asset.asset_code} · ${asset.serial_number}`,
      path: `/assets/${asset.id}`,
    }));
    const employees = (employeesQuery.data?.data ?? []).map((employee: Employee) => ({
      kind: 'Employees' as const,
      id: employee.id,
      title: employee.employee_name,
      subtitle: `${employee.employee_id} · ${employee.email}`,
      path: `/employees?q=${encodeURIComponent(employee.employee_id)}`,
    }));
    const subscriptions = (subscriptionsQuery.data?.data ?? []).map(
      (subscription: Subscription) => ({
        kind: 'Subscriptions' as const,
        id: subscription.id,
        title: subscription.subscription_name,
        subtitle: subscription.service_provider,
        path: `/subscriptions/${subscription.id}`,
      }),
    );
    return [
      { kind: 'Assets', hits: assets },
      { kind: 'Employees', hits: employees },
      { kind: 'Subscriptions', hits: subscriptions },
    ];
  }, [assetsQuery.data?.data, employeesQuery.data?.data, subscriptionsQuery.data?.data]);
  const hits = groups.flatMap((group) => group.hits);
  const loading =
    assetsQuery.isFetching || employeesQuery.isFetching || subscriptionsQuery.isFetching;

  function openHit(hit: SearchHit) {
    setSearchOpen(false);
    setQuery('');
    navigate(hit.path);
  }

  function handleSearchKeys(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowDown' && hits.length > 0) {
      event.preventDefault();
      setSelectedIndex((index) => (index + 1) % hits.length);
    } else if (event.key === 'ArrowUp' && hits.length > 0) {
      event.preventDefault();
      setSelectedIndex((index) => (index - 1 + hits.length) % hits.length);
    } else if (event.key === 'Enter' && hits[selectedIndex]) {
      event.preventDefault();
      openHit(hits[selectedIndex]);
    }
  }

  return (
    <>
      <div className="mb-4 flex justify-end gap-2">
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Search size={13} />}
          onClick={() => setSearchOpen(true)}
        >
          Search{' '}
          <kbd className="ml-1 rounded-sm border border-hairline px-1 font-mono text-[10px] text-secondary">
            Ctrl K
          </kbd>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          aria-label="Keyboard shortcut help"
          onClick={() => setHelpOpen(true)}
        >
          ?
        </Button>
      </div>
      <Dialog
        open={searchOpen}
        onOpenChange={(open) => {
          setSearchOpen(open);
          if (!open) setQuery('');
        }}
        title="Search workspace"
        description="Find an asset, employee, or subscription. Use ↑ ↓ and Enter to open a result."
        maxWidthClass="max-w-[640px]"
      >
        <div onKeyDown={handleSearchKeys}>
          <Input
            autoFocus
            aria-label="Search assets, employees, and subscriptions"
            leftAdornment={<Search size={15} />}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search name, asset code, or serial number"
          />
          <div className="mt-4 max-h-[55vh] overflow-y-auto">
            {!debouncedQuery && (
              <p className="py-8 text-center text-table text-secondary">
                Start typing to search the ledger.
              </p>
            )}
            {debouncedQuery && loading && (
              <p role="status" className="py-4 text-table text-secondary">
                Searching…
              </p>
            )}
            {debouncedQuery && !loading && hits.length === 0 && (
              <p className="py-8 text-center text-table text-secondary">
                No matching records found.
              </p>
            )}
            {groups.map(
              (group) =>
                group.hits.length > 0 && (
                  <section key={group.kind} className="mb-3 last:mb-0">
                    <h3 className="border-b border-hairline pb-1.5 text-caption font-medium uppercase tracking-wide text-secondary">
                      {group.kind}
                    </h3>
                    <ul className="mt-1">
                      {group.hits.map((hit) => {
                        const index = hits.indexOf(hit);
                        return (
                          <li key={`${hit.kind}-${hit.id}`}>
                            <button
                              type="button"
                              aria-current={index === selectedIndex ? 'true' : undefined}
                              onMouseEnter={() => setSelectedIndex(index)}
                              onClick={() => openHit(hit)}
                              className={`flex w-full items-start justify-between gap-3 border-b border-hairline px-2.5 py-2 text-left ${index === selectedIndex ? 'bg-accent-tint/60' : 'hover:bg-subtle'}`}
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-table font-medium text-ink">
                                  {hit.title}
                                </span>
                                <span className="block truncate font-mono text-caption text-secondary">
                                  {hit.subtitle}
                                </span>
                              </span>
                              <span className="shrink-0 pt-0.5 text-caption text-accent">Open</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ),
            )}
          </div>
          <p className="mt-3 border-t border-hairline pt-2 text-caption text-secondary">
            Esc closes · Ctrl/⌘ K opens search
          </p>
        </div>
      </Dialog>
      <Dialog
        open={helpOpen}
        onOpenChange={setHelpOpen}
        title="Keyboard shortcuts"
        description="Move through the workspace without leaving the keyboard."
      >
        <dl className="divide-y divide-hairline">
          <div className="flex justify-between gap-4 py-2.5">
            <dt className="text-table text-secondary">Open workspace search</dt>
            <dd className="font-mono text-table text-ink">Ctrl / ⌘ K</dd>
          </div>
          <div className="flex justify-between gap-4 py-2.5">
            <dt className="text-table text-secondary">Show shortcut help</dt>
            <dd className="font-mono text-table text-ink">?</dd>
          </div>
          <div className="flex justify-between gap-4 py-2.5">
            <dt className="text-table text-secondary">Search results</dt>
            <dd className="font-mono text-table text-ink">↑ ↓ · Enter · Esc</dd>
          </div>
        </dl>
        <div className="mt-3 flex justify-end">
          <Button variant="secondary" onClick={() => setHelpOpen(false)}>
            Close
          </Button>
        </div>
      </Dialog>
    </>
  );
}
