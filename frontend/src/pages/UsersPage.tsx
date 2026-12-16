import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, UserX } from 'lucide-react';
import { authApi } from '@/api';
import { useAuth } from '@/auth/auth-context';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  FormField,
  Input,
  PageHeader,
  Panel,
  Select,
  StatusDot,
  useToast,
  type DataTableColumn,
} from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import type { AdminUser, UserCreateRequest, UserRole } from '@/types/api';

const ROLES: UserRole[] = ['admin', 'manager', 'viewer'];

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [newUser, setNewUser] = useState<UserCreateRequest>({
    email: '',
    full_name: '',
    role: 'viewer',
    password: '',
  });
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const usersQuery = useQuery({
    queryKey: ['users', 'list', debouncedSearch],
    queryFn: async ({ signal }) => {
      const firstPage = await authApi.listUsers(
        { page: 1, page_size: 100, sort: 'email', order: 'asc' },
        signal,
      );
      const totalPages = firstPage.meta?.total_pages ?? 1;
      const remainingPages = await Promise.all(
        Array.from({ length: Math.max(0, totalPages - 1) }, (_, index) =>
          authApi.listUsers(
            { page: index + 2, page_size: 100, sort: 'email', order: 'asc' },
            signal,
          ),
        ),
      );
      return {
        ...firstPage,
        data: [...firstPage.data, ...remainingPages.flatMap((response) => response.data)],
      };
    },
  });
  const allUsers = usersQuery.data?.data ?? [];
  const users = allUsers.filter((entry) =>
    `${entry.email} ${entry.full_name}`.toLowerCase().includes(debouncedSearch.toLowerCase()),
  );
  const activeAdminCount = allUsers.filter(
    (entry) => entry.role === 'admin' && entry.is_active,
  ).length;
  const invalidateUsers = () => queryClient.invalidateQueries({ queryKey: ['users'] });
  const createMutation = useMutation({
    mutationFn: (payload: UserCreateRequest) => authApi.createUser(payload),
    onSuccess: async () => {
      await invalidateUsers();
      setCreateOpen(false);
      setNewUser({ email: '', full_name: '', role: 'viewer', password: '' });
      toast.success('User created.');
    },
    onError: (error: Error) => setFormError(error.message),
  });
  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: { role?: UserRole; is_active?: boolean; new_password?: string };
    }) => authApi.updateUser(id, payload),
    onSuccess: async (_response, variables) => {
      await invalidateUsers();
      setResetTarget(null);
      setDeactivateTarget(null);
      setNewPassword('');
      toast.success(
        variables.payload.new_password
          ? 'Password reset.'
          : variables.payload.is_active === false
            ? 'User deactivated.'
            : variables.payload.is_active === true
              ? 'User reactivated.'
              : 'User role updated.',
      );
    },
    onError: (error: Error) => {
      setFormError(error.message);
      toast.error('User update failed', error.message);
    },
  });

  function updateRole(target: AdminUser, role: UserRole) {
    if (target.id === currentUser?.id) {
      toast.error('Self-demotion blocked', 'You cannot change your own role.');
      return;
    }
    if (target.is_active && target.role === 'admin' && role !== 'admin' && activeAdminCount <= 1) {
      toast.error(
        'Last administrator protected',
        'Promote another active user before demoting this account.',
      );
      return;
    }
    updateMutation.mutate({ id: target.id, payload: { role } });
  }

  const columns: DataTableColumn<AdminUser>[] = [
    {
      key: 'email',
      header: 'Account',
      mobileRole: 'primary',
      render: (row) => (
        <div>
          <p className="font-medium text-ink">{row.email}</p>
          <p className="text-caption text-secondary">{row.full_name || 'No display name'}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      mobileRole: 'meta',
      render: (row) => {
        const isSelf = row.id === currentUser?.id;
        const lastAdmin = row.is_active && row.role === 'admin' && activeAdminCount <= 1;
        return isSelf ? (
          <div>
            <span className="capitalize text-ink">{row.role}</span>
            <p className="text-caption text-secondary">Your own role is locked</p>
            {lastAdmin && <p className="mt-1 text-caption text-warn">Only active administrator</p>}
          </div>
        ) : (
          <div>
            <Select
              aria-label={`Role for ${row.email}`}
              value={row.role}
              onValueChange={(value) => updateRole(row, value as UserRole)}
              disabled={updateMutation.isPending}
              options={ROLES.map((role) => ({
                value: role,
                label: `${role.charAt(0).toUpperCase()}${role.slice(1)}`,
                disabled: lastAdmin && role !== 'admin',
                disabledReason: lastAdmin
                  ? 'Promote another active administrator first'
                  : undefined,
              }))}
            />
            {lastAdmin && <p className="mt-1 text-caption text-warn">Only active administrator</p>}
          </div>
        );
      },
    },
    {
      key: 'is_active',
      header: 'Status',
      mobileRole: 'status',
      render: (row) => (
        <StatusDot
          tone={row.is_active ? 'ok' : 'neutral'}
          label={row.is_active ? 'Active' : 'Inactive'}
        />
      ),
    },
    {
      key: 'created_at',
      header: 'Created',
      mobileRole: 'hidden',
      render: (row) => (
        <span className="font-mono text-caption text-secondary">
          {formatDateTime(row.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      mobileRole: 'hidden',
      render: (row) => {
        const isSelf = row.id === currentUser?.id;
        const lastAdmin = row.is_active && row.role === 'admin' && activeAdminCount <= 1;
        return (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Reset password for ${row.email}`}
              onClick={() => {
                setResetTarget(row);
                setNewPassword('');
                setFormError('');
              }}
            >
              <KeyRound size={14} />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`${row.is_active ? 'Deactivate' : 'Activate'} ${row.email}`}
              title={
                isSelf
                  ? 'You cannot deactivate your own account'
                  : lastAdmin
                    ? 'Last active administrator cannot be deactivated'
                    : undefined
              }
              disabled={isSelf || lastAdmin || updateMutation.isPending}
              onClick={() =>
                row.is_active
                  ? setDeactivateTarget(row)
                  : updateMutation.mutate({ id: row.id, payload: { is_active: true } })
              }
            >
              <UserX size={14} />
            </Button>
          </div>
        );
      },
    },
  ];

  function createUser() {
    setFormError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newUser.email.trim())) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (newUser.password.length < 12) {
      setFormError('Use a temporary password with at least 12 characters.');
      return;
    }
    createMutation.mutate({
      ...newUser,
      email: newUser.email.trim().toLowerCase(),
      full_name: newUser.full_name?.trim() || undefined,
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users"
        description="Workspace access, roles, and account status."
        actions={
          <Button
            leftIcon={<Plus size={14} />}
            onClick={() => {
              setFormError('');
              setCreateOpen(true);
            }}
          >
            Create user
          </Button>
        }
      />
      <Panel title="Administrator safeguards">
        <p className="text-table text-secondary">
          You cannot demote or deactivate your own account. The last active administrator cannot be
          demoted or deactivated; promote another active user first.
        </p>
      </Panel>
      <Panel
        title="Workspace users"
        description={`${usersQuery.data?.meta?.total ?? users.length} accounts`}
        noPadding
      >
        <div className="border-b border-hairline p-3">
          <Input
            aria-label="Search users"
            placeholder="Search name or email"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <DataTable
          columns={columns}
          rows={users}
          getRowKey={(row) => row.id}
          loading={usersQuery.isLoading}
          error={usersQuery.error instanceof Error ? usersQuery.error.message : null}
          onRetry={() => void usersQuery.refetch()}
          meta={usersQuery.data?.meta}
        />
      </Panel>

      <Dialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create user"
        description="A new account can sign in with the temporary password."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button loading={createMutation.isPending} onClick={createUser}>
              Create account
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField label="Email" required>
            <Input
              type="email"
              autoComplete="off"
              value={newUser.email}
              onChange={(event) => setNewUser({ ...newUser, email: event.target.value })}
            />
          </FormField>
          <FormField label="Full name">
            <Input
              value={newUser.full_name ?? ''}
              onChange={(event) => setNewUser({ ...newUser, full_name: event.target.value })}
            />
          </FormField>
          <FormField label="Role">
            <Select
              aria-label="New user role"
              value={newUser.role ?? 'viewer'}
              onValueChange={(role) => setNewUser({ ...newUser, role: role as UserRole })}
              options={ROLES.map((role) => ({
                value: role,
                label: `${role.charAt(0).toUpperCase()}${role.slice(1)}`,
              }))}
            />
          </FormField>
          <FormField label="Temporary password" required hint="At least 12 characters.">
            <Input
              type="password"
              autoComplete="new-password"
              value={newUser.password}
              onChange={(event) => setNewUser({ ...newUser, password: event.target.value })}
            />
          </FormField>
          {formError && (
            <p role="alert" className="text-caption text-danger">
              {formError}
            </p>
          )}
        </div>
      </Dialog>
      <Dialog
        open={resetTarget !== null}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
        title="Reset password"
        description={
          resetTarget ? `Set a new temporary password for ${resetTarget.email}.` : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button
              loading={updateMutation.isPending}
              onClick={() => {
                if (newPassword.length < 12) {
                  setFormError('Use a password with at least 12 characters.');
                  return;
                }
                if (resetTarget)
                  updateMutation.mutate({
                    id: resetTarget.id,
                    payload: { new_password: newPassword },
                  });
              }}
            >
              Reset password
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField label="New temporary password" required hint="At least 12 characters.">
            <Input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </FormField>
          {formError && (
            <p role="alert" className="text-caption text-danger">
              {formError}
            </p>
          )}
        </div>
      </Dialog>
      <ConfirmDialog
        open={deactivateTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
        title="Deactivate this account?"
        description={
          deactivateTarget
            ? `${deactivateTarget.email} will no longer be able to sign in. Their history is retained.`
            : 'Select a user account to deactivate.'
        }
        confirmLabel="Deactivate account"
        tone="danger"
        loading={updateMutation.isPending}
        onConfirm={() => {
          if (deactivateTarget)
            updateMutation.mutate({ id: deactivateTarget.id, payload: { is_active: false } });
        }}
      />
    </div>
  );
}
