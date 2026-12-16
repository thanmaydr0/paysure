import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle } from 'lucide-react';
import { assetsApi, employeesApi } from '@/api';
import {
  Button,
  Combobox,
  Dialog,
  FormField,
  StatusDot,
  Textarea,
  getStatusTone,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { invalidateAssetQueries, queryKeys } from '@/lib/queryKeys';
import type { Asset } from '@/types/api';

export interface AssignAssetDialogProps {
  asset: Asset | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAssigned?: (asset: Asset) => void;
}

export function AssignAssetDialog({
  asset,
  open,
  onOpenChange,
  onAssigned,
}: AssignAssetDialogProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [note, setNote] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [employeeError, setEmployeeError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const activeEmployeesParams = {
    status: 'Active' as const,
    q: debouncedQuery || undefined,
    page_size: 100,
    sort: 'employee_name' as const,
    order: 'asc' as const,
  };

  const employeesQuery = useQuery({
    queryKey: queryKeys.employees.list(activeEmployeesParams),
    queryFn: ({ signal }) => employeesApi.list(activeEmployeesParams, signal),
    enabled: open,
  });

  const activeEmployees = employeesQuery.data?.data ?? [];

  const assignMutation = useMutation({
    mutationFn: ({
      assetId,
      employeeId,
      assignNote,
    }: {
      assetId: number;
      employeeId: number;
      assignNote: string;
    }) => assetsApi.assign(assetId, { employee_id: employeeId, note: assignNote }),
    onSuccess: (response) => {
      const updated = response.data;
      invalidateAssetQueries(queryClient, {
        assetId: updated.id,
        employeeIds: [updated.assigned_employee_id],
      });
      const assigneeName = updated.assigned_employee?.employee_name ?? 'selected employee';
      toast.success(`Asset ${updated.asset_code} assigned to ${assigneeName}.`);
      resetFormState();
      onAssigned?.(updated);
      onOpenChange(false);
    },
    onError: (caught) => {
      if (caught instanceof ApiError) {
        const employeeFieldError = caught.details.find((d) => d.field === 'employee_id');
        if (employeeFieldError) {
          setEmployeeError(employeeFieldError.message);
        } else {
          setBannerError(caught.message);
        }
      } else {
        setBannerError('Unable to assign asset. Check your connection and try again.');
      }
    },
  });

  function resetFormState() {
    setSelectedEmployeeId('');
    setNote('');
    setSearchQuery('');
    setDebouncedQuery('');
    setEmployeeError(null);
    setBannerError(null);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && assignMutation.isPending) {
      return;
    }
    if (!nextOpen) {
      resetFormState();
    }
    onOpenChange(nextOpen);
  }

  function handleAssignSubmit() {
    if (!asset) return;
    setEmployeeError(null);
    setBannerError(null);

    const parsedEmployeeId = Number(selectedEmployeeId);
    if (!selectedEmployeeId || !Number.isInteger(parsedEmployeeId) || parsedEmployeeId <= 0) {
      setEmployeeError('Select an active employee to assign this asset.');
      return;
    }

    assignMutation.mutate({
      assetId: asset.id,
      employeeId: parsedEmployeeId,
      assignNote: note.trim(),
    });
  }

  const employeeOptions = activeEmployees.map((emp) => ({
    value: String(emp.id),
    label: emp.employee_name,
    secondaryText: `${emp.employee_id} · ${emp.department}`,
  }));

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title={asset ? `Assign ${asset.asset_code}` : 'Assign asset'}
      description="Only Active employees are eligible to hold IT assets."
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            disabled={assignMutation.isPending}
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={assignMutation.isPending}
            onClick={handleAssignSubmit}
          >
            Assign asset
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {asset && (
          <div className="flex items-center justify-between gap-3 rounded-sm border border-hairline bg-subtle px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-table font-medium text-ink">{asset.asset_name}</p>
              <p className="truncate font-mono text-caption text-secondary">
                {asset.asset_code} · {asset.brand} {asset.model}
              </p>
            </div>
            <StatusDot tone={getStatusTone(asset.asset_status)} label={asset.asset_status} />
          </div>
        )}

        {bannerError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-sm border border-danger-border bg-danger-tint p-3 text-table text-danger"
          >
            <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" />
            <span>{bannerError}</span>
          </div>
        )}

        <FormField
          label="Active Employee"
          required
          hint="Search by employee name, ID, or email."
          error={employeeError ?? undefined}
        >
          <Combobox
            value={selectedEmployeeId}
            onValueChange={(next) => {
              setSelectedEmployeeId(next);
              setEmployeeError(null);
            }}
            options={employeeOptions}
            onSearchChange={setSearchQuery}
            disableClientFilter
            loading={employeesQuery.isFetching}
            placeholder="Select active employee"
            searchPlaceholder="Search active employees"
            emptyMessage="No active employees match your search."
            disabled={assignMutation.isPending}
          />
        </FormField>

        <FormField
          label="Assignment Note"
          hint="Optional handover context recorded in audit history."
        >
          <Textarea
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Handed over with charger and sleeve."
            disabled={assignMutation.isPending}
          />
        </FormField>
      </div>
    </Dialog>
  );
}
