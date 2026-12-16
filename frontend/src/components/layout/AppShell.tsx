import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as VisuallyHidden from '@radix-ui/react-visually-hidden';
import {
  Bell,
  ChevronsUpDown,
  Laptop,
  Layers,
  LayoutGrid,
  Lightbulb,
  LogOut,
  Menu,
  UserCog,
  UserRound,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth, useCan } from '@/auth/auth-context';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { ColdStartBanner } from './ColdStartBanner';
import { WorkspaceCommands } from './WorkspaceCommands';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const PRIMARY_NAV: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutGrid, end: true },
  { to: '/employees', label: 'Employees', icon: Users },
  { to: '/assets', label: 'IT Assets', icon: Laptop },
  { to: '/subscriptions', label: 'Subscriptions', icon: Layers },
  { to: '/recommendations', label: 'Recommendations', icon: Lightbulb },
  { to: '/budgets', label: 'Budgets', icon: Wallet },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/users', label: 'Users', icon: UserCog },
  { to: '/reminders', label: 'Reminders', icon: Bell },
];

function roleLabel(role: string): string {
  if (role === 'admin') return 'Administrator';
  if (role === 'manager') return 'Manager';
  return 'Viewer';
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, signOut } = useAuth();
  const isAdmin = useCan('admin');
  const canWrite = useCan('write');
  const visibleAdminNav = ADMIN_NAV.filter((item) => item.to !== '/users' || isAdmin);
  const navigate = useNavigate();

  const displayName = user?.full_name.trim() || user?.email || 'Workspace user';
  const initial = displayName.slice(0, 1).toUpperCase();

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center border-b border-hairline px-4">
        <Link
          to="/"
          onClick={onNavigate}
          className="flex flex-col leading-tight focus-visible:rounded-sm"
        >
          <span className="text-[15px] font-semibold tracking-tight text-ink">PayAssured</span>
          <span className="text-caption text-secondary">Operations ledger</span>
        </Link>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-4">
        <div>
          <p className="mb-1.5 px-2.5 text-[11px] font-medium uppercase tracking-[0.06em] text-secondary">
            Workspace
          </p>
          <ul className="space-y-0.5">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'relative flex items-center gap-2.5 rounded-sm border-l-2 py-1.5 pl-2.5 pr-2.5 text-table transition-colors duration-100',
                        isActive
                          ? 'border-accent font-medium text-accent'
                          : 'border-transparent text-secondary hover:bg-canvas/80 hover:text-ink',
                      )
                    }
                  >
                    <Icon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                </li>
              );
            })}
          </ul>
        </div>

        {canWrite && (
          <div className="mt-6">
            <p className="mb-1.5 px-2.5 text-[11px] font-medium uppercase tracking-[0.06em] text-secondary">
              Administration
            </p>
            <ul className="space-y-0.5">
              {visibleAdminNav.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          'relative flex items-center gap-2.5 rounded-sm border-l-2 py-1.5 pl-2.5 pr-2.5 text-table transition-colors duration-100',
                          isActive
                            ? 'border-accent font-medium text-accent'
                            : 'border-transparent text-secondary hover:bg-canvas/80 hover:text-ink',
                        )
                      }
                    >
                      <Icon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>

      <div className="border-t border-hairline p-3">
        <DropdownMenu>
          <DropdownMenuTrigger>
            <button
              type="button"
              className="flex w-full items-center gap-2.5 rounded-sm border border-transparent px-2 py-1.5 text-left transition-colors hover:border-hairline hover:bg-surface"
            >
              <span className="sr-only">Account menu for </span>
              <span
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-hairline bg-surface font-mono text-caption font-semibold text-ink"
              >
                {initial}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-table font-medium text-ink">
                  {displayName}
                </span>
                <span className="block truncate text-caption text-secondary">
                  {roleLabel(user?.role ?? 'viewer')}
                </span>
              </span>
              <ChevronsUpDown
                size={14}
                strokeWidth={1.5}
                className="shrink-0 text-secondary"
                aria-hidden="true"
              />
            </button>
          </DropdownMenuTrigger>

          <DropdownMenuContent side="top" align="start" className="w-[208px]">
            <DropdownMenuLabel>
              <span className="block truncate font-mono text-caption text-ink">{user?.email}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                onNavigate?.();
                navigate('/settings/profile');
              }}
            >
              <UserRound size={15} strokeWidth={1.5} className="text-secondary" />
              <span>Profile settings</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              tone="danger"
              onSelect={() => {
                onNavigate?.();
                signOut();
              }}
            >
              <LogOut size={15} strokeWidth={1.5} />
              <span>Sign out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function AppShell() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const displayName = user?.full_name.trim() || user?.email || 'Workspace user';
  const initial = displayName.slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-surface focus:px-3 focus:py-2 focus:text-table focus:font-medium focus:text-ink focus:shadow-floating"
      >
        Skip to content
      </a>

      {/* Fixed desktop sidebar (>= 1024px) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] border-r border-hairline bg-subtle lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile / tablet top bar (< 1024px) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-hairline bg-subtle px-4 lg:hidden">
        <div className="flex items-center gap-2.5">
          <IconButton
            variant="ghost"
            size="md"
            aria-label="Open navigation menu"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={18} strokeWidth={1.5} />
          </IconButton>
          <Link to="/" className="text-[15px] font-semibold tracking-tight text-ink">
            PayAssured
          </Link>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger>
            <button
              type="button"
              className="inline-flex h-8 items-center gap-2 rounded-sm border border-hairline bg-surface px-2 text-caption font-medium text-ink"
            >
              <span className="sr-only">Account menu for </span>
              <span className="font-mono font-semibold">{initial}</span>
              <span className="hidden max-w-[140px] truncate sm:inline">{displayName}</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{user?.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate('/settings/profile')}>
              <UserRound size={15} strokeWidth={1.5} className="text-secondary" />
              <span>Profile settings</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem tone="danger" onSelect={signOut}>
              <LogOut size={15} strokeWidth={1.5} />
              <span>Sign out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {/* Mobile / tablet slide-over drawer */}
      <DialogPrimitive.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-ink/30 lg:hidden" />
          <DialogPrimitive.Content className="animate-layer-in fixed inset-y-0 left-0 z-50 w-[260px] border-r border-hairline bg-subtle shadow-floating focus:outline-none lg:hidden">
            <VisuallyHidden.Root>
              <DialogPrimitive.Title>Workspace navigation</DialogPrimitive.Title>
              <DialogPrimitive.Description>
                Navigate across PayAssured ledger modules.
              </DialogPrimitive.Description>
            </VisuallyHidden.Root>
            <div className="absolute right-2.5 top-3 z-10">
              <IconButton
                variant="ghost"
                size="sm"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={16} strokeWidth={1.5} />
              </IconButton>
            </div>
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Main workspace pane */}
      <div className="flex min-h-screen flex-col lg:pl-[232px]">
        <ColdStartBanner />
        <main
          id="main-content"
          className="mx-auto w-full max-w-workspace flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6"
        >
          <WorkspaceCommands />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
