import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Laptop } from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { assetsApi, employeesApi } from '@/api';
import { useCan } from '@/auth/auth-context';
import {
  Badge,
  Button,
  Combobox,
  ConfirmDialog,
  ErrorState,
  FormField,
  Input,
  KeyValue,
  Select,
  Sheet,
  Skeleton,
  StatusDot,
  getStatusTone,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import type { Employee, EmployeeAssignedAsset, EmployeeUpdateRequest } from '@/types/api';
import { employeeFormSchema, type EmployeeFormValues } from './employee-schema';

export interface EmployeeDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: Employee | null;
  departments: string[];
  onCreated?: (employee: Employee) => void;
}

const VALIDATION_FIELDS = new Set<keyof EmployeeFormValues>([
  'employee_id',
  'employee_name',
  'email',
  'department',
  'employment_status',
]);

export function EmployeeDrawer({
  open,
  onOpenChange,
  employee,
  departments,
  onCreated,
}: EmployeeDrawerProps) {
  const canWrite = useCan('write');
  const queryClient = useQueryClient();
  const toast = useToast();

  const isEdit = employee !== null;
  const isReadOnly = isEdit && !canWrite;

  const [conflictAssetBanner, setConflictAssetBanner] = useState<string | null>(null);
  const [formBannerError, setFormBannerError] = useState<string | null>(null);
  const [unassignTarget, setUnassignTarget] = useState<EmployeeAssignedAsset | null>(null);

  const detailQuery = useQuery({
    queryKey: ['employees', 'detail', employee?.id],
    queryFn: ({ signal }) => employeesApi.get(employee!.id, signal),
    enabled: open && isEdit && employee !== null,
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    defaultValues: {
      employee_name: '',
      employee_id: '',
      email: '',
      department: '',
      employment_status: 'Active',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (employee) {
      reset({
        employee_name: employee.employee_name,
        employee_id: employee.employee_id,
        email: employee.email,
        department: employee.department,
        employment_status: employee.employment_status,
      });
    } else {
      reset({
        employee_name: '',
        employee_id: '',
        email: '',
        department: '',
        employment_status: 'Active',
      });
    }
  }, [employee, open, reset]);

  const createMutation = useMutation({
    mutationFn: (values: EmployeeFormValues) => employeesApi.create(values),
    onSuccess: (response) => {
      const created = response.data;
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Employee ${created.employee_id} created.`);
      onCreated?.(created);
      onOpenChange(false);
    },
    onError: (caught) => handleApiFormError(caught),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, values }: { id: number; values: EmployeeUpdateRequest }) =>
      employeesApi.update(id, values),
    onSuccess: (response) => {
      const updated = response.data;
      setConflictAssetBanner(null);
      setFormBannerError(null);
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Employee ${updated.employee_id} updated.`);
      onOpenChange(false);
    },
    onError: (caught) => handleApiFormError(caught),
  });

  const unassignMutation = useMutation({
    mutationFn: (assetId: number) =>
      assetsApi.unassign(assetId, { note: 'Unassigned from employee directory' }),
    onSuccess: (response) => {
      setUnassignTarget(null);
      setConflictAssetBanner(null);
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      void queryClient.invalidateQueries({ queryKey: ['assets'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      toast.success(`Asset ${response.data.asset_code} unassigned.`);
    },
    onError: (caught) => {
      const msg = caught instanceof ApiError ? caught.message : 'Unable to unassign asset.';
      toast.error('Unassignment failed', msg);
    },
  });

  function handleApiFormError(caught: unknown) {
    setFormBannerError(null);
    setConflictAssetBanner(null);

    if (!(caught instanceof ApiError)) {
      setFormBannerError('Could not save employee. Check your connection and try again.');
      return;
    }

    if (caught.code === 'employee_has_assigned_assets') {
      setError('employment_status', { message: caught.message });
      setConflictAssetBanner(caught.message);
      return;
    }

    let mappedAnyField = false;
    for (const detail of caught.details) {
      if (VALIDATION_FIELDS.has(detail.field as keyof EmployeeFormValues)) {
        setError(detail.field as keyof EmployeeFormValues, { message: detail.message });
        mappedAnyField = true;
      }
    }

    if (!mappedAnyField) {
      setFormBannerError(caught.message);
    }
  }

  const isPending = createMutation.isPending || updateMutation.isPending;

  function onSubmit(values: EmployeeFormValues) {
    setFormBannerError(null);
    setConflictAssetBanner(null);
    if (isEdit && employee) {
      const patch: EmployeeUpdateRequest = {};
      if (values.employee_name !== employee.employee_name) {
        patch.employee_name = values.employee_name;
      }
      if (values.employee_id !== employee.employee_id) {
        patch.employee_id = values.employee_id;
      }
      if (values.email !== employee.email) {
        patch.email = values.email;
      }
      if (values.department !== employee.department) {
        patch.department = values.department;
      }
      if (values.employment_status !== employee.employment_status) {
        patch.employment_status = values.employment_status;
      }
      updateMutation.mutate({ id: employee.id, values: patch });
    } else {
      createMutation.mutate(values);
    }
  }

  const assignedAssets = detailQuery.data?.data.assigned_assets ?? [];
  const departmentOptions = departments.map((dept) => ({ value: dept, label: dept }));

  const drawerTitle = !isEdit
    ? 'Add employee'
    : isReadOnly
      ? employee.employee_name
      : `Edit ${employee.employee_name}`;
  const drawerDescription = !isEdit
    ? 'Create a staff record to enable IT asset assignments.'
    : isReadOnly
      ? 'Employee profile and currently assigned hardware.'
      : 'Update employee details or manage assets held.';

  const handleDrawerOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && (isPending || unassignMutation.isPending)) {
      return;
    }
    if (!nextOpen) {
      setConflictAssetBanner(null);
      setFormBannerError(null);
      setUnassignTarget(null);
    }
    onOpenChange(nextOpen);
  };

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={handleDrawerOpenChange}
        title={drawerTitle}
        description={drawerDescription}
        footer={
          isReadOnly ? (
            <Button variant="secondary" onClick={() => handleDrawerOpenChange(false)}>
              Close
            </Button>
          ) : (
            <>
              <Button
                variant="secondary"
                disabled={isPending}
                onClick={() => handleDrawerOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="employee-drawer-form"
                variant="primary"
                loading={isPending}
              >
                {isEdit ? 'Save changes' : 'Create employee'}
              </Button>
            </>
          )
        }
      >
        <div className="space-y-6">
          {isReadOnly && employee ? (
            <KeyValue
              columns={1}
              items={[
                { label: 'Employee ID', value: employee.employee_id, mono: true },
                { label: 'Name', value: employee.employee_name },
                { label: 'Email', value: employee.email },
                { label: 'Department', value: employee.department },
                {
                  label: 'Status',
                  value: (
                    <StatusDot
                      tone={getStatusTone(employee.employment_status)}
                      label={employee.employment_status}
                    />
                  ),
                },
              ]}
            />
          ) : (
            <form
              id="employee-drawer-form"
              noValidate
              onSubmit={(event) => void handleSubmit(onSubmit)(event)}
              className="space-y-4"
            >
              {formBannerError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-sm border border-danger-border bg-danger-tint p-3 text-table text-danger"
                >
                  <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                  <span>{formBannerError}</span>
                </div>
              )}

              <FormField label="Employee Name" required error={errors.employee_name?.message}>
                <Input
                  placeholder="Priya Nair"
                  disabled={isPending}
                  {...register('employee_name')}
                />
              </FormField>

              <FormField
                label="Employee ID"
                required
                hint="2-32 letters, digits, hyphens or underscores."
                error={errors.employee_id?.message}
              >
                <Input
                  mono
                  placeholder="PA-1015"
                  disabled={isPending}
                  {...register('employee_id')}
                />
              </FormField>

              <FormField label="Email" required error={errors.email?.message}>
                <Input
                  type="email"
                  placeholder="priya.nair@example.com"
                  disabled={isPending}
                  {...register('email')}
                />
              </FormField>

              <FormField
                label="Department"
                required
                hint="Choose an existing department or type a new one."
                error={errors.department?.message}
              >
                <Controller
                  name="department"
                  control={control}
                  render={({ field }) => (
                    <Combobox
                      value={field.value}
                      onValueChange={field.onChange}
                      options={departmentOptions}
                      allowCustomValue
                      customValueLabel={(q) => `Use "${q}"`}
                      placeholder="Select or type department"
                      searchPlaceholder="Search or type new department"
                      emptyMessage="Type a department name to add it."
                      disabled={isPending}
                    />
                  )}
                />
              </FormField>

              <FormField
                label="Employment Status"
                required
                error={errors.employment_status?.message}
              >
                <Controller
                  name="employment_status"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={field.onChange}
                      disabled={isPending}
                      options={[
                        { value: 'Active', label: 'Active' },
                        { value: 'Inactive', label: 'Inactive' },
                      ]}
                    />
                  )}
                />
              </FormField>
            </form>
          )}

          {conflictAssetBanner && (
            <div
              role="alert"
              className="space-y-2 rounded-sm border border-danger-border bg-danger-tint p-3.5 text-table text-ink"
            >
              <div className="flex items-start gap-2 font-medium text-danger">
                <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                <span>{conflictAssetBanner}</span>
              </div>
              {assignedAssets.length > 0 && (
                <div className="pl-6">
                  <p className="text-caption text-secondary">
                    Unassign all held assets below before marking this employee inactive:
                  </p>
                  <ul className="mt-1.5 flex flex-wrap gap-2">
                    {assignedAssets.map((asset) => (
                      <li key={asset.id}>
                        <Link
                          to={`/assets/${asset.id}`}
                          className="inline-flex items-center gap-1 rounded-sm border border-danger-border bg-surface px-2 py-0.5 font-mono text-caption font-medium text-danger hover:bg-subtle"
                        >
                          <span>{asset.asset_code}</span>
                          <span className="font-sans text-secondary">· {asset.asset_name}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {isEdit && (
            <section className="border-t border-hairline pt-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-table font-semibold text-ink">Assets currently held</h3>
                <Badge tone="neutral">{assignedAssets.length}</Badge>
              </div>

              {detailQuery.isError ? (
                <ErrorState
                  title="Unable to load held assets"
                  message={
                    detailQuery.error instanceof ApiError
                      ? detailQuery.error.message
                      : 'Could not retrieve assigned hardware.'
                  }
                  onRetry={() => void detailQuery.refetch()}
                />
              ) : detailQuery.isLoading ? (
                <div className="space-y-2.5">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : assignedAssets.length === 0 ? (
                <div className="flex items-center gap-2 rounded-sm border border-hairline bg-subtle px-3.5 py-3 text-caption text-secondary">
                  <Laptop size={15} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                  <span>No assets currently assigned to this employee.</span>
                </div>
              ) : (
                <ul className="divide-y divide-hairline rounded-sm border border-hairline bg-surface">
                  {assignedAssets.map((asset) => (
                    <li
                      key={asset.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <Link
                          to={`/assets/${asset.id}`}
                          className="inline-flex items-center gap-2 text-table font-medium text-ink hover:text-accent"
                        >
                          <span className="font-mono text-caption text-accent">
                            {asset.asset_code}
                          </span>
                          <span className="truncate">{asset.asset_name}</span>
                        </Link>
                        <p className="text-caption text-secondary">
                          {asset.asset_category}
                          {asset.assigned_since
                            ? ` · Assigned since ${formatDate(asset.assigned_since)}`
                            : ''}
                        </p>
                      </div>

                      {canWrite && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setUnassignTarget(asset)}
                        >
                          Unassign
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </Sheet>

      <ConfirmDialog
        open={Boolean(unassignTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !unassignMutation.isPending) setUnassignTarget(null);
        }}
        tone="danger"
        title={unassignTarget ? `Unassign ${unassignTarget.asset_code}` : 'Unassign asset'}
        description={
          unassignTarget && employee
            ? `Remove ${unassignTarget.asset_name} (${unassignTarget.asset_code}) from ${employee.employee_name} and mark it Available.`
            : ''
        }
        confirmLabel="Unassign asset"
        loading={unassignMutation.isPending}
        onConfirm={() => {
          if (unassignTarget) {
            unassignMutation.mutate(unassignTarget.id);
          }
        }}
      />
    </>
  );
}
