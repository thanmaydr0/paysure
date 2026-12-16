import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Download,
  History,
  Laptop,
  Pencil,
  Printer,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { assetsApi, authApi, employeesApi, exportsApi } from '@/api';
import { useAuth, useCan } from '@/auth/auth-context';
import {
  ASSET_CATEGORIES,
  normalizeMoneyDecimal,
  type AssetFormValues,
} from '@/components/assets/asset-schema';
import { AssetForm } from '@/components/assets/AssetForm';
import { AssignAssetDialog } from '@/components/assets/AssignAssetDialog';
import { UnassignAssetDialog } from '@/components/assets/UnassignAssetDialog';
import {
  Badge,
  Button,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  ErrorState,
  KeyValue,
  MoneyText,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  StatusDot,
  Textarea,
  Tooltip,
  getStatusTone,
  useToast,
  type SelectOption,
} from '@/components/ui';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { useCsvExport } from '@/hooks/useCsvExport';
import { ApiError, openPdfInWindow } from '@/lib/api';
import { daysUntilIST, formatDate, formatDateTime } from '@/lib/format';
import { invalidateAssetQueries, queryKeys } from '@/lib/queryKeys';
import type { Asset, AssetStatus, AssetUpdateRequest } from '@/types/api';

const EDITABLE_STATUSES: Array<Exclude<AssetStatus, 'Assigned'>> = [
  'Available',
  'Under Maintenance',
  'Retired',
];

function renderWarrantyLine(asset: Asset) {
  const days = daysUntilIST(asset.warranty_expiry_date);
  let detail = '';
  if (days !== null) {
    if (days < 0) {
      const overdue = Math.abs(days);
      detail = overdue === 1 ? 'Expired 1 day ago' : `Expired ${overdue} days ago`;
    } else if (days === 0) {
      detail = 'Expires today';
    } else if (days === 1) {
      detail = 'Expires in 1 day';
    } else {
      detail = `${days} days remaining`;
    }
  }

  return (
    <div className="space-y-1">
      <div className="font-mono tabular-nums text-ink">
        {formatDate(asset.warranty_expiry_date)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <StatusDot tone={getStatusTone(asset.warranty_status)} label={asset.warranty_status} />
        {detail && <span className="text-caption text-secondary">· {detail}</span>}
      </div>
    </div>
  );
}

export function AssetDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = useCan('write');
  const isAdmin = user?.role === 'admin';
  const historyExport = useCsvExport();

  const parsedId = id && /^[1-9]\d*$/.test(id) ? Number(id) : null;

  const [editing, setEditing] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [unassignOpen, setUnassignOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [confirmStatusTarget, setConfirmStatusTarget] = useState<Exclude<
    AssetStatus,
    'Assigned'
  > | null>(null);
  const [qrPreview, setQrPreview] = useState<{
    assetId: number;
    url?: string;
    error?: string;
  } | null>(null);
  const [printingLabel, setPrintingLabel] = useState(false);

  useEffect(() => {
    if (parsedId === null) return;
    const controller = new AbortController();
    let active = true;
    let imageUrl: string | null = null;
    void assetsApi
      .fetchQrBlobUrl(parsedId, controller.signal)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        imageUrl = url;
        setQrPreview({ assetId: parsedId, url });
      })
      .catch((error: unknown) => {
        if (active) {
          setQrPreview({
            assetId: parsedId,
            error: error instanceof Error ? error.message : 'Unable to load the QR label.',
          });
        }
      });
    return () => {
      active = false;
      controller.abort();
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [parsedId]);

  const assetQuery = useQuery({
    queryKey: queryKeys.assets.detail(parsedId ?? 0),
    queryFn: ({ signal }) => assetsApi.get(parsedId!, signal),
    enabled: parsedId !== null,
  });

  const metaQuery = useQuery({
    queryKey: queryKeys.assets.meta(),
    queryFn: ({ signal }) => assetsApi.meta(signal),
    staleTime: 5 * 60_000,
  });

  const asset = assetQuery.data?.data ?? null;

  const holderQuery = useQuery({
    queryKey: queryKeys.employees.detail(asset?.assigned_employee_id ?? 0),
    queryFn: ({ signal }) => employeesApi.get(asset!.assigned_employee_id!, signal),
    enabled: Boolean(asset?.assigned_employee_id),
  });

  const employeesDirectoryParams = {
    page_size: 100,
    sort: 'employee_name' as const,
    order: 'asc' as const,
  };
  const employeesDirectoryQuery = useQuery({
    queryKey: queryKeys.employees.list(employeesDirectoryParams),
    queryFn: ({ signal }) => employeesApi.list(employeesDirectoryParams, signal),
    enabled: Boolean(asset && asset.history.length > 0),
    staleTime: 60_000,
  });

  const usersDirectoryQuery = useQuery({
    queryKey: ['users', 'directory-lookup'] as const,
    queryFn: ({ signal }) => authApi.listUsers({ page_size: 100 }, signal),
    enabled: Boolean(isAdmin && asset && asset.history.length > 0),
    staleTime: 60_000,
  });

  const employeeLookup = useMemo(() => {
    const map = new Map<number, string>();
    for (const emp of employeesDirectoryQuery.data?.data ?? []) {
      map.set(emp.id, `${emp.employee_name} (${emp.employee_id})`);
    }
    if (asset?.assigned_employee) {
      map.set(
        asset.assigned_employee.id,
        `${asset.assigned_employee.employee_name} (${asset.assigned_employee.employee_id})`,
      );
    }
    return map;
  }, [asset, employeesDirectoryQuery.data?.data]);

  const userLookup = useMemo(() => {
    const map = new Map<number, string>();
    if (user) {
      map.set(user.id, user.full_name || user.email);
    }
    for (const u of usersDirectoryQuery.data?.data ?? []) {
      map.set(u.id, u.full_name || u.email);
    }
    return map;
  }, [user, usersDirectoryQuery.data?.data]);

  const currentNotes = notesDraft ?? asset?.notes ?? '';
  const hasUnsavedNotes = asset !== null && notesDraft !== null && notesDraft !== asset.notes;

  const unsavedGuard = useUnsavedChangesGuard((editing && editDirty) || hasUnsavedNotes);

  const editMutation = useMutation({
    mutationFn: (values: AssetFormValues) => {
      if (!asset) throw new Error('Asset not loaded');
      const patch: AssetUpdateRequest = {};
      if (values.asset_name !== asset.asset_name) patch.asset_name = values.asset_name;
      if (values.asset_code !== asset.asset_code) patch.asset_code = values.asset_code;
      if (values.asset_category !== asset.asset_category)
        patch.asset_category = values.asset_category;
      if (values.brand !== asset.brand) patch.brand = values.brand;
      if (values.model !== asset.model) patch.model = values.model;
      if (values.serial_number !== asset.serial_number) patch.serial_number = values.serial_number;
      if (values.purchase_date !== asset.purchase_date) patch.purchase_date = values.purchase_date;
      const normalizedPrice = normalizeMoneyDecimal(values.purchase_price);
      if (normalizedPrice !== asset.purchase_price) patch.purchase_price = normalizedPrice;
      if (values.warranty_expiry_date !== asset.warranty_expiry_date)
        patch.warranty_expiry_date = values.warranty_expiry_date;
      return assetsApi.update(asset.id, patch);
    },
    onSuccess: (response) => {
      const updated = response.data;
      setEditing(false);
      setEditDirty(false);
      invalidateAssetQueries(queryClient, {
        assetId: updated.id,
        employeeIds: [updated.assigned_employee_id],
      });
      toast.success(`Asset ${updated.asset_code} updated.`);
    },
  });

  const statusMutation = useMutation({
    mutationFn: (nextStatus: Exclude<AssetStatus, 'Assigned'>) => {
      if (!asset) throw new Error('Asset not loaded');
      return assetsApi.update(asset.id, { asset_status: nextStatus });
    },
    onSuccess: (response) => {
      const updated = response.data;
      const prevEmpId = asset?.assigned_employee_id;
      setConfirmStatusTarget(null);
      invalidateAssetQueries(queryClient, {
        assetId: updated.id,
        employeeIds: [prevEmpId, updated.assigned_employee_id],
      });
      toast.success(`Asset ${updated.asset_code} status set to ${updated.asset_status}.`);
    },
    onError: (caught) => {
      const msg = caught instanceof ApiError ? caught.message : 'Unable to update asset status.';
      toast.error('Status change failed', msg);
    },
  });

  const notesMutation = useMutation({
    mutationFn: (nextNotes: string) => {
      if (!asset) throw new Error('Asset not loaded');
      return assetsApi.update(asset.id, { notes: nextNotes });
    },
    onSuccess: (response) => {
      const updated = response.data;
      setNotesDraft(null);
      invalidateAssetQueries(queryClient, { assetId: updated.id });
      toast.success('Notes saved.');
    },
    onError: (caught) => {
      const msg = caught instanceof ApiError ? caught.message : 'Unable to save notes.';
      toast.error('Notes save failed', msg);
    },
  });

  function requestStatusChange(nextValue: string) {
    if (!asset || !canWrite) return;
    if (nextValue === 'Assigned') return;
    const nextStatus = nextValue as Exclude<AssetStatus, 'Assigned'>;
    if (nextStatus === asset.asset_status) return;

    if (asset.assigned_employee_id !== null) {
      setConfirmStatusTarget(nextStatus);
      return;
    }
    statusMutation.mutate(nextStatus);
  }

  async function printQrLabel(assetId: number) {
    if (printingLabel) return;
    const printWindow = window.open('about:blank', '_blank');
    if (!printWindow) {
      toast.error('Print window blocked', 'Allow pop-ups to open this asset label.');
      return;
    }
    setPrintingLabel(true);
    try {
      const { blob, contentType } = await assetsApi.labelPdf(assetId);
      if (!contentType.includes('application/pdf'))
        throw new Error('The label response was not a PDF.');
      openPdfInWindow(printWindow, blob);
    } catch (error) {
      printWindow.close();
      toast.error(
        'QR label failed',
        error instanceof Error ? error.message : 'Unable to open the label.',
      );
    } finally {
      setPrintingLabel(false);
    }
  }

  if (
    parsedId === null ||
    (assetQuery.error instanceof ApiError && assetQuery.error.status === 404)
  ) {
    return (
      <div className="space-y-4">
        <PageHeader
          breadcrumb={
            <Link to="/assets" className="inline-flex items-center gap-1 hover:text-accent">
              <ArrowLeft size={12} strokeWidth={1.75} />
              <span>IT Assets</span>
            </Link>
          }
          title="Asset not found"
        />
        <Panel>
          <EmptyState
            icon={Laptop}
            title="This asset could not be found."
            description="It may have been removed or the URL asset ID is invalid."
            action={
              <Button variant="secondary" onClick={() => navigate('/assets')}>
                Back to IT Assets
              </Button>
            }
          />
        </Panel>
      </div>
    );
  }

  if (assetQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="space-y-2 border-b border-hairline pb-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Panel title="Specifications">
              <div className="space-y-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-8 w-full" />
                ))}
              </div>
            </Panel>
          </div>
          <div className="space-y-4 lg:col-span-5">
            <Panel title="Assignment">
              <Skeleton className="h-20 w-full" />
            </Panel>
            <Panel title="Status">
              <Skeleton className="h-12 w-full" />
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  if (assetQuery.error || !asset) {
    const message =
      assetQuery.error instanceof ApiError
        ? assetQuery.error.message
        : assetQuery.error instanceof Error
          ? assetQuery.error.message
          : 'Unable to load asset details.';
    return (
      <div className="space-y-4">
        <PageHeader
          breadcrumb={
            <Link to="/assets" className="inline-flex items-center gap-1 hover:text-accent">
              <ArrowLeft size={12} strokeWidth={1.75} />
              <span>IT Assets</span>
            </Link>
          }
          title="Asset detail"
        />
        <ErrorState message={message} onRetry={() => void assetQuery.refetch()} />
      </div>
    );
  }

  const categories = metaQuery.data?.data.categories ?? ASSET_CATEGORIES;
  const holder = holderQuery.data?.data ?? null;
  const canAssign = asset.asset_status === 'Available';
  const isAssigned = asset.asset_status === 'Assigned';

  const statusSelectOptions: SelectOption[] = [
    { value: 'Available', label: 'Available' },
    {
      value: 'Assigned',
      label: 'Assigned',
      disabled: true,
      disabledReason: 'Use Assign',
    },
    { value: 'Under Maintenance', label: 'Under Maintenance' },
    { value: 'Retired', label: 'Retired' },
  ];

  const assignBlockedReason =
    asset.asset_status === 'Under Maintenance'
      ? 'Assets marked Under Maintenance cannot be assigned.'
      : asset.asset_status === 'Retired'
        ? 'Retired assets cannot be assigned.'
        : null;

  return (
    <div className="space-y-4">
      <PageHeader
        breadcrumb={
          <Link to="/assets" className="inline-flex items-center gap-1 hover:text-accent">
            <ArrowLeft size={12} strokeWidth={1.75} />
            <span>IT Assets</span>
          </Link>
        }
        title={asset.asset_name}
        description={`${asset.brand} · ${asset.model}`}
        actions={
          <>
            <span className="inline-flex items-center gap-2 rounded-sm border border-hairline bg-surface px-2.5 py-1.5">
              <span className="font-mono text-table font-medium text-ink">{asset.asset_code}</span>
              <span className="h-3.5 w-px bg-hairline" aria-hidden="true" />
              <StatusDot tone={getStatusTone(asset.asset_status)} label={asset.asset_status} />
            </span>

            {canWrite && (
              <>
                <Button
                  variant="secondary"
                  leftIcon={<Pencil size={14} strokeWidth={1.5} />}
                  onClick={() => {
                    if (editing) {
                      setEditing(false);
                      setEditDirty(false);
                    } else {
                      setEditing(true);
                    }
                  }}
                >
                  {editing ? 'Cancel edit' : 'Edit'}
                </Button>

                {isAssigned ? (
                  <Button
                    variant="secondary"
                    leftIcon={<UserMinus size={14} strokeWidth={1.5} />}
                    onClick={() => setUnassignOpen(true)}
                  >
                    Unassign
                  </Button>
                ) : canAssign ? (
                  <Button
                    variant="primary"
                    leftIcon={<UserPlus size={14} strokeWidth={1.5} />}
                    onClick={() => setAssignOpen(true)}
                  >
                    Assign
                  </Button>
                ) : (
                  <Tooltip
                    content={assignBlockedReason ?? 'Only Available assets can be assigned.'}
                  >
                    <span tabIndex={0}>
                      <Button
                        variant="primary"
                        disabled
                        leftIcon={<UserPlus size={14} strokeWidth={1.5} />}
                      >
                        Assign
                      </Button>
                    </span>
                  </Tooltip>
                )}

                <DropdownMenu>
                  <DropdownMenuTrigger>
                    <Button
                      variant="secondary"
                      loading={statusMutation.isPending}
                      rightIcon={<ChevronDown size={14} strokeWidth={1.5} />}
                    >
                      Change status
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {EDITABLE_STATUSES.map((statusOption) => (
                      <DropdownMenuItem
                        key={statusOption}
                        disabled={statusOption === asset.asset_status}
                        onSelect={() => requestStatusChange(statusOption)}
                      >
                        <StatusDot tone={getStatusTone(statusOption)} label={statusOption} />
                        {statusOption === asset.asset_status && (
                          <Check size={14} strokeWidth={1.75} className="ml-auto text-accent" />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left column: Specifications view / inline edit */}
        <div className="lg:col-span-7">
          <Panel
            title="Specifications"
            description={
              editing
                ? 'Update hardware metadata, purchase values, or warranty expiry.'
                : 'Hardware identity, procurement details, and warranty state.'
            }
            actions={
              canWrite && !editing ? (
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<Pencil size={13} strokeWidth={1.5} />}
                  onClick={() => setEditing(true)}
                >
                  Edit details
                </Button>
              ) : undefined
            }
          >
            {editing ? (
              <AssetForm
                mode="edit"
                categories={categories}
                defaultValues={{
                  asset_name: asset.asset_name,
                  asset_code: asset.asset_code,
                  asset_category: asset.asset_category,
                  brand: asset.brand,
                  model: asset.model,
                  serial_number: asset.serial_number,
                  purchase_date: asset.purchase_date,
                  purchase_price: asset.purchase_price,
                  warranty_expiry_date: asset.warranty_expiry_date,
                  notes: asset.notes,
                }}
                submitting={editMutation.isPending}
                serverError={editMutation.error}
                submitLabel="Save details"
                onDirtyChange={setEditDirty}
                onCancel={() => {
                  setEditing(false);
                  setEditDirty(false);
                }}
                onSubmit={(values) => {
                  editMutation.mutate(values);
                }}
              />
            ) : (
              <KeyValue
                columns={2}
                items={[
                  { label: 'Asset ID', value: asset.asset_code, mono: true },
                  { label: 'Category', value: asset.asset_category },
                  { label: 'Brand', value: asset.brand },
                  { label: 'Model', value: asset.model },
                  {
                    label: 'Serial Number',
                    value: asset.serial_number,
                    mono: true,
                    fullWidth: true,
                  },
                  { label: 'Purchase Date', value: formatDate(asset.purchase_date), mono: true },
                  {
                    label: 'Purchase Price',
                    value: <MoneyText value={asset.purchase_price} />,
                    mono: true,
                  },
                  {
                    label: 'Warranty',
                    value: renderWarrantyLine(asset),
                    fullWidth: true,
                  },
                  { label: 'Created', value: formatDateTime(asset.created_at), mono: true },
                  { label: 'Updated', value: formatDateTime(asset.updated_at), mono: true },
                ]}
              />
            )}
          </Panel>
        </div>

        {/* Right column: Assignment, Status, Notes, History */}
        <div className="space-y-4 lg:col-span-5">
          <Panel title="QR label" description="Scan to open this asset record.">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex h-28 w-28 items-center justify-center border border-hairline bg-white p-2">
                {qrPreview?.assetId === asset.id && qrPreview.url ? (
                  <img
                    src={qrPreview.url}
                    alt={`QR code for ${asset.asset_code}`}
                    className="h-full w-full object-contain"
                  />
                ) : qrPreview?.assetId === asset.id && qrPreview.error ? (
                  <span role="status" className="text-center text-caption text-danger">
                    QR preview unavailable
                  </span>
                ) : (
                  <span role="status" className="text-caption text-secondary">
                    Loading QR…
                  </span>
                )}
              </div>
              <div className="flex flex-col items-start gap-2">
                <p className="font-mono text-caption text-secondary">{asset.asset_code}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Download size={13} strokeWidth={1.5} />}
                  onClick={() =>
                    void assetsApi
                      .downloadQrPng(asset.id, asset.asset_code)
                      .catch((error: unknown) =>
                        toast.error(
                          'QR download failed',
                          error instanceof Error ? error.message : 'Unable to download QR PNG.',
                        ),
                      )
                  }
                >
                  Download PNG
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={printingLabel}
                  leftIcon={<Printer size={13} strokeWidth={1.5} />}
                  onClick={() => void printQrLabel(asset.id)}
                >
                  Print label
                </Button>
              </div>
            </div>
          </Panel>

          <Panel
            title="Assignment"
            actions={
              canWrite &&
              (isAssigned ? (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<UserMinus size={13} strokeWidth={1.5} />}
                  onClick={() => setUnassignOpen(true)}
                >
                  Unassign
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!canAssign}
                  leftIcon={<UserPlus size={13} strokeWidth={1.5} />}
                  onClick={() => setAssignOpen(true)}
                >
                  Assign
                </Button>
              ))
            }
          >
            {isAssigned && asset.assigned_employee ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-table font-semibold text-ink">
                      {asset.assigned_employee.employee_name}
                    </p>
                    <p className="font-mono text-caption text-secondary">
                      {asset.assigned_employee.employee_id}
                    </p>
                  </div>
                  <Link
                    to={`/employees?q=${encodeURIComponent(asset.assigned_employee.employee_id)}`}
                    className="shrink-0 text-caption font-medium text-accent hover:underline"
                  >
                    View employee
                  </Link>
                </div>

                {holderQuery.isLoading ? (
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-4 w-52" />
                  </div>
                ) : holder ? (
                  <div className="grid grid-cols-1 gap-1.5 border-t border-hairline pt-2.5 text-caption">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-secondary">Department</span>
                      <span className="font-medium text-ink">{holder.department}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-secondary">Email</span>
                      <span className="truncate font-mono text-ink">{holder.email}</span>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-table text-secondary">Not assigned</p>
                {assignBlockedReason && (
                  <p className="rounded-sm border border-warn-border bg-warn-tint px-2.5 py-2 text-caption text-warn">
                    {assignBlockedReason}
                  </p>
                )}
              </div>
            )}
          </Panel>

          <Panel title="Status" description="Operational lifecycle state.">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-caption text-secondary">Current status</span>
                <StatusDot tone={getStatusTone(asset.asset_status)} label={asset.asset_status} />
              </div>

              {canWrite && (
                <div>
                  <Select
                    aria-label="Asset lifecycle status"
                    value={asset.asset_status}
                    onValueChange={requestStatusChange}
                    options={statusSelectOptions}
                    disabled={statusMutation.isPending}
                  />
                  <p className="mt-1.5 text-caption text-secondary">
                    Set Assigned via the Assign action. Changing away from Assigned unassigns the
                    custodian.
                  </p>
                </div>
              )}
            </div>
          </Panel>

          <Panel
            title="Notes"
            actions={
              hasUnsavedNotes ? (
                <Badge tone="warn">Unsaved changes</Badge>
              ) : notesMutation.isSuccess && !hasUnsavedNotes ? (
                <span className="text-caption text-secondary">Saved</span>
              ) : undefined
            }
          >
            <div className="space-y-3">
              <Textarea
                aria-label="Asset notes"
                rows={4}
                value={currentNotes}
                onChange={(event) => setNotesDraft(event.target.value)}
                readOnly={!canWrite}
                disabled={!canWrite || notesMutation.isPending}
                placeholder="No notes recorded for this asset."
              />

              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-caption tabular-nums text-secondary">
                  {currentNotes.length} characters
                </span>
                {canWrite && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!hasUnsavedNotes}
                    loading={notesMutation.isPending}
                    onClick={() => notesMutation.mutate(currentNotes)}
                  >
                    Save notes
                  </Button>
                )}
              </div>
            </div>
          </Panel>

          <Panel
            title="Assignment history"
            description="Custody events recorded in IST."
            actions={
              <Button
                variant="secondary"
                size="sm"
                loading={historyExport.isDownloading}
                leftIcon={<Download size={13} strokeWidth={1.5} />}
                onClick={() =>
                  void historyExport.download(
                    () => exportsApi.assignmentHistory({ asset_id: asset.id }),
                    `${asset.asset_code}-assignment-history`,
                  )
                }
              >
                Export history
              </Button>
            }
          >
            {asset.history.length === 0 ? (
              <div className="flex items-center gap-2 py-2 text-table text-secondary">
                <History size={15} strokeWidth={1.5} className="text-tertiary" />
                <span>No assignment events recorded yet.</span>
              </div>
            ) : (
              <ol className="divide-y divide-hairline">
                {asset.history.map((event) => {
                  const employeeLabel =
                    event.employee_id !== null
                      ? (employeeLookup.get(event.employee_id) ?? `Employee #${event.employee_id}`)
                      : 'Unknown employee';
                  const actorLabel =
                    event.performed_by_user_id !== null
                      ? (userLookup.get(event.performed_by_user_id) ??
                        `User #${event.performed_by_user_id}`)
                      : 'System';

                  return (
                    <li key={event.id} className="space-y-1 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <StatusDot
                          tone={event.action === 'assigned' ? 'info' : 'neutral'}
                          label={
                            event.action === 'assigned'
                              ? `Assigned to ${employeeLabel}`
                              : `Unassigned from ${employeeLabel}`
                          }
                        />
                      </div>
                      <p className="font-mono text-caption text-secondary">
                        {formatDateTime(event.occurred_at)} · by {actorLabel}
                      </p>
                      {event.note && <p className="text-caption text-ink">{event.note}</p>}
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        </div>
      </div>

      <AssignAssetDialog asset={asset} open={assignOpen} onOpenChange={setAssignOpen} />

      <UnassignAssetDialog asset={asset} open={unassignOpen} onOpenChange={setUnassignOpen} />

      <ConfirmDialog
        open={confirmStatusTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !statusMutation.isPending) {
            setConfirmStatusTarget(null);
          }
        }}
        title={
          confirmStatusTarget ? `Change status to ${confirmStatusTarget}?` : 'Change asset status?'
        }
        description={
          asset.assigned_employee
            ? `${asset.asset_code} is currently assigned to ${asset.assigned_employee.employee_name}. Changing its status to ${confirmStatusTarget ?? 'this state'} will automatically unassign the asset and add an entry to assignment history.`
            : 'This will update the asset lifecycle status.'
        }
        confirmLabel="Confirm status change"
        tone={confirmStatusTarget === 'Retired' ? 'danger' : 'primary'}
        loading={statusMutation.isPending}
        onConfirm={() => {
          if (confirmStatusTarget) {
            statusMutation.mutate(confirmStatusTarget);
          }
        }}
      />

      <ConfirmDialog
        open={unsavedGuard.confirmOpen}
        onOpenChange={unsavedGuard.setConfirmOpen}
        title="Discard unsaved changes?"
        description="You have unsaved changes on this asset. Leaving now will discard them."
        confirmLabel="Leave page"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={unsavedGuard.confirmLeave}
      />
    </div>
  );
}
