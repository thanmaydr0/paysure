import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Copy,
  Download,
  Eye,
  Laptop,
  MoreHorizontal,
  Plus,
  Printer,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { assetsApi, employeesApi } from '@/api';
import { useCan } from '@/auth/auth-context';
import { ASSET_CATEGORIES } from '@/components/assets/asset-schema';
import { AssignAssetDialog } from '@/components/assets/AssignAssetDialog';
import { UnassignAssetDialog } from '@/components/assets/UnassignAssetDialog';
import {
  Button,
  Checkbox,
  Combobox,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FilterBar,
  IconButton,
  MoneyText,
  PageHeader,
  Select,
  StatusDot,
  Switch,
  getStatusTone,
  useToast,
  type DataTableColumn,
} from '@/components/ui';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { useCsvExport } from '@/hooks/useCsvExport';
import { ApiError, openPdfInWindow } from '@/lib/api';
import { cn } from '@/lib/cn';
import { daysUntilIST, formatDate } from '@/lib/format';
import { queryKeys } from '@/lib/queryKeys';
import type { Asset, AssetCategory, AssetListParams, AssetStatus, SortOrder } from '@/types/api';

const ASSET_FILTER_DEFAULTS = {
  filters: {
    category: '',
    status: '',
    assigned_employee_id: '',
    warranty_expiring_within_days: '',
  },
  defaultSort: 'asset_code',
  defaultOrder: 'asc' as const,
  defaultPageSize: 25,
};

const ASSET_STATUSES: AssetStatus[] = ['Available', 'Assigned', 'Under Maintenance', 'Retired'];

const ALLOWED_SORTS = new Set<NonNullable<AssetListParams['sort']>>([
  'asset_code',
  'asset_name',
  'purchase_price',
  'purchase_date',
  'warranty_expiry_date',
  'created_at',
]);

const SORT_MENU_OPTIONS = [
  { value: 'asset_code:asc', label: 'Asset ID (A–Z)' },
  { value: 'asset_code:desc', label: 'Asset ID (Z–A)' },
  { value: 'asset_name:asc', label: 'Asset Name (A–Z)' },
  { value: 'purchase_price:desc', label: 'Purchase Price (High–Low)' },
  { value: 'purchase_price:asc', label: 'Purchase Price (Low–High)' },
  { value: 'purchase_date:desc', label: 'Purchase Date (Newest)' },
  { value: 'purchase_date:asc', label: 'Purchase Date (Oldest)' },
  { value: 'warranty_expiry_date:asc', label: 'Warranty Expiry (Soonest)' },
];

function renderWarrantyCell(asset: Asset) {
  const days = daysUntilIST(asset.warranty_expiry_date);
  let annotation: string | null = null;
  let toneClass = 'text-secondary';

  if (days !== null) {
    if (days < 0) {
      annotation = 'Expired';
      toneClass = 'text-danger';
    } else if (days === 0) {
      annotation = 'Today';
      toneClass = 'text-warn';
    } else if (days <= 30) {
      annotation = days === 1 ? '1 day' : `${days} days`;
      toneClass = 'text-warn';
    }
  } else if (asset.warranty_status === 'Expired') {
    annotation = 'Expired';
    toneClass = 'text-danger';
  }

  return (
    <div className="flex flex-col leading-tight">
      <span className="font-mono text-table tabular-nums text-ink">
        {formatDate(asset.warranty_expiry_date)}
      </span>
      {annotation && (
        <span className={cn('text-caption font-medium', toneClass)}>{annotation}</span>
      )}
    </div>
  );
}

export function AssetsPage() {
  const navigate = useNavigate();
  const canWrite = useCan('write');
  const toast = useToast();
  const csvExport = useCsvExport();

  const {
    q,
    page,
    pageSize,
    sort,
    order,
    filters,
    hasActiveFilters,
    setSearch,
    setFilter,
    setSort,
    setPage,
    setPageSize,
    clearFilters,
  } = useUrlFilters(ASSET_FILTER_DEFAULTS);

  const [assignTarget, setAssignTarget] = useState<Asset | null>(null);
  const [unassignTarget, setUnassignTarget] = useState<Asset | null>(null);
  const [printMode, setPrintMode] = useState(false);
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<number>>(() => new Set());
  const [printingLabels, setPrintingLabels] = useState(false);

  const resolvedSort = (
    ALLOWED_SORTS.has(sort as NonNullable<AssetListParams['sort']>) ? sort : 'asset_code'
  ) as NonNullable<AssetListParams['sort']>;

  const warrantyDaysNum = filters.warranty_expiring_within_days
    ? Number(filters.warranty_expiring_within_days)
    : undefined;

  const queryParams: AssetListParams = {
    page,
    page_size: pageSize,
    q: q || undefined,
    category: (filters.category || undefined) as AssetCategory | undefined,
    status: (filters.status || undefined) as AssetStatus | undefined,
    assigned_employee_id: filters.assigned_employee_id || undefined,
    warranty_expiring_within_days:
      warrantyDaysNum !== undefined && Number.isInteger(warrantyDaysNum) && warrantyDaysNum >= 0
        ? warrantyDaysNum
        : undefined,
    sort: resolvedSort,
    order,
  };

  const assetsQuery = useQuery({
    queryKey: queryKeys.assets.list(queryParams),
    queryFn: ({ signal }) => assetsApi.list(queryParams, signal),
  });

  const metaQuery = useQuery({
    queryKey: queryKeys.assets.meta(),
    queryFn: ({ signal }) => assetsApi.meta(signal),
    staleTime: 5 * 60_000,
  });

  const employeeFilterParams = {
    page_size: 100,
    sort: 'employee_name' as const,
    order: 'asc' as const,
  };
  const employeesQuery = useQuery({
    queryKey: queryKeys.employees.list(employeeFilterParams),
    queryFn: ({ signal }) => employeesApi.list(employeeFilterParams, signal),
    staleTime: 60_000,
  });

  const assets = assetsQuery.data?.data ?? [];
  const meta = assetsQuery.data?.meta;
  const categories = metaQuery.data?.data.categories ?? ASSET_CATEGORIES;
  const statuses = metaQuery.data?.data.statuses ?? ASSET_STATUSES;

  const employeeFilterOptions = useMemo(() => {
    const base = [{ value: 'unassigned', label: 'Unassigned', secondaryText: 'No custodian' }];
    const rows = (employeesQuery.data?.data ?? []).map((emp) => ({
      value: String(emp.id),
      label: emp.employee_name,
      secondaryText: `${emp.employee_id} · ${emp.department}`,
    }));
    return [...base, ...rows];
  }, [employeesQuery.data?.data]);

  const selectedOnPage = assets.filter((asset) => selectedAssetIds.has(asset.id)).length;
  const pageSelectionState: boolean | 'indeterminate' =
    assets.length > 0 && selectedOnPage === assets.length
      ? true
      : selectedOnPage > 0
        ? 'indeterminate'
        : false;

  function updateSelectedAssets(assetIds: number[], checked: boolean) {
    setSelectedAssetIds((current) => {
      const next = new Set(current);
      for (const assetId of assetIds) {
        if (checked) next.add(assetId);
        else next.delete(assetId);
      }
      return next;
    });
  }

  async function printSelectedLabels() {
    if (selectedAssetIds.size === 0 || printingLabels) return;
    const printWindow = window.open('about:blank', '_blank');
    if (!printWindow) {
      toast.error('Print window blocked', 'Allow pop-ups to open the label sheet.');
      return;
    }
    setPrintingLabels(true);
    try {
      const { blob, contentType } = await assetsApi.qrSheetPdf([...selectedAssetIds]);
      if (!contentType.includes('application/pdf')) {
        throw new Error('The label sheet response was not a PDF.');
      }
      openPdfInWindow(printWindow, blob);
      toast.success(
        'Label sheet opened.',
        `${selectedAssetIds.size} asset labels are ready to print.`,
      );
    } catch (error) {
      printWindow.close();
      const message = error instanceof Error ? error.message : 'Unable to open the label sheet.';
      toast.error('Label sheet failed', message);
    } finally {
      setPrintingLabels(false);
    }
  }

  async function handleCopyAssetCode(code: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      }
      toast.success(`Copied ${code}.`);
    } catch {
      toast.error('Clipboard unavailable', `Asset ID is ${code}.`);
    }
  }

  const columns: DataTableColumn<Asset>[] = [
    {
      key: 'asset_code',
      header: 'Asset ID',
      mono: true,
      sortable: true,
      sortKey: 'asset_code',
      mobileRole: 'meta',
      render: (row) => <span className="font-mono font-medium text-ink">{row.asset_code}</span>,
    },
    {
      key: 'asset_name',
      header: 'Asset Name',
      sortable: true,
      sortKey: 'asset_name',
      mobileRole: 'primary',
      cellClassName: 'py-1.5',
      render: (row) => (
        <div className="min-w-0 leading-tight">
          <p className="truncate font-medium text-ink">{row.asset_name}</p>
          <p className="truncate text-caption text-secondary">
            {row.brand} · {row.model}
          </p>
        </div>
      ),
    },
    {
      key: 'asset_category',
      header: 'Category',
      mobileRole: 'hidden',
      render: (row) => row.asset_category,
    },
    {
      key: 'brand',
      header: 'Brand',
      mobileRole: 'hidden',
      render: (row) => row.brand,
    },
    {
      key: 'purchase_price',
      header: 'Purchase Price',
      align: 'right',
      mono: true,
      sortable: true,
      sortKey: 'purchase_price',
      mobileRole: 'meta',
      render: (row) => <MoneyText value={row.purchase_price} />,
    },
    {
      key: 'assigned_employee',
      header: 'Assigned Employee',
      mobileRole: 'meta',
      render: (row) =>
        row.assigned_employee ? (
          <span className="text-ink">{row.assigned_employee.employee_name}</span>
        ) : (
          <span className="text-tertiary">—</span>
        ),
    },
    {
      key: 'warranty_expiry_date',
      header: 'Warranty Expiry',
      sortable: true,
      sortKey: 'warranty_expiry_date',
      mobileRole: 'hidden',
      cellClassName: 'py-1.5',
      render: (row) => renderWarrantyCell(row),
    },
    {
      key: 'asset_status',
      header: 'Status',
      mobileRole: 'status',
      render: (row) => (
        <StatusDot tone={getStatusTone(row.asset_status)} label={row.asset_status} />
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      width: '56px',
      mobileRole: 'hidden',
      render: (row) => (
        <DropdownMenu>
          <DropdownMenuTrigger>
            <IconButton
              variant="ghost"
              size="sm"
              aria-label={`Actions for ${row.asset_code}`}
              onClick={(event) => event.stopPropagation()}
            >
              <MoreHorizontal size={15} strokeWidth={1.5} />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => navigate(`/assets/${row.id}`)}>
              <Eye size={14} strokeWidth={1.5} className="text-secondary" />
              <span>View</span>
            </DropdownMenuItem>
            {canWrite && row.asset_status !== 'Assigned' && (
              <DropdownMenuItem
                disabled={row.asset_status !== 'Available'}
                onSelect={() => setAssignTarget(row)}
              >
                <UserPlus size={14} strokeWidth={1.5} className="text-secondary" />
                <span>Assign...</span>
              </DropdownMenuItem>
            )}
            {canWrite && row.asset_status === 'Assigned' && (
              <DropdownMenuItem tone="danger" onSelect={() => setUnassignTarget(row)}>
                <UserMinus size={14} strokeWidth={1.5} />
                <span>Unassign</span>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void handleCopyAssetCode(row.asset_code)}>
              <Copy size={14} strokeWidth={1.5} className="text-secondary" />
              <span>Copy asset ID</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const visibleColumns: DataTableColumn<Asset>[] = printMode
    ? [
        {
          key: 'select_for_print',
          header: 'Select',
          width: '72px',
          mobileRole: 'meta',
          render: (row) => (
            <div
              onClick={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
            >
              <Checkbox
                checked={selectedAssetIds.has(row.id)}
                ariaLabel={`Select ${row.asset_code}`}
                onCheckedChange={(checked) => updateSelectedAssets([row.id], checked)}
              />
            </div>
          ),
        },
        ...columns,
      ]
    : columns;

  const errorMessage =
    assetsQuery.error instanceof ApiError
      ? assetsQuery.error.message
      : assetsQuery.error instanceof Error
        ? assetsQuery.error.message
        : null;

  const sortCombined = `${resolvedSort}:${order}`;
  const sortSelectValue = SORT_MENU_OPTIONS.some((opt) => opt.value === sortCombined)
    ? sortCombined
    : 'asset_code:asc';

  return (
    <div className="space-y-4">
      <PageHeader
        title="IT Assets"
        description="Company hardware inventory, custodian assignments, and warranty expiry tracking."
        actions={
          <>
            <Button
              variant="secondary"
              loading={csvExport.isDownloading}
              leftIcon={<Download size={14} strokeWidth={1.5} />}
              onClick={() =>
                void csvExport.download(() => assetsApi.exportCsv({ ...queryParams }), 'Assets')
              }
            >
              Export CSV
            </Button>
            <Button
              variant={printMode ? 'primary' : 'secondary'}
              aria-pressed={printMode}
              leftIcon={<Printer size={14} strokeWidth={1.5} />}
              onClick={() => {
                setPrintMode((active) => !active);
                if (printMode) setSelectedAssetIds(new Set());
              }}
            >
              {printMode ? 'Exit print mode' : 'Print QR labels'}
            </Button>
            {canWrite && (
              <Button
                variant="primary"
                leftIcon={<Plus size={15} strokeWidth={1.75} />}
                onClick={() => navigate('/assets/new')}
              >
                New asset
              </Button>
            )}
          </>
        }
      />

      <FilterBar
        searchValue={q}
        onSearchChange={setSearch}
        searchPlaceholder="Search name, ID, or serial"
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearFilters}
      >
        <div className="w-full sm:w-[144px]">
          <Select
            aria-label="Filter by category"
            value={filters.category}
            onValueChange={(value) => setFilter('category', value)}
            options={[
              { value: '', label: 'All categories' },
              ...categories.map((cat) => ({ value: cat, label: cat })),
            ]}
          />
        </div>

        <div className="w-full sm:w-[152px]">
          <Select
            aria-label="Filter by status"
            value={filters.status}
            onValueChange={(value) => setFilter('status', value)}
            options={[
              { value: '', label: 'All statuses' },
              ...statuses.map((st) => ({ value: st, label: st })),
            ]}
          />
        </div>

        <div className="w-full sm:w-[196px]">
          <Combobox
            aria-label="Filter by assigned employee"
            value={filters.assigned_employee_id}
            onValueChange={(value) => setFilter('assigned_employee_id', value)}
            options={employeeFilterOptions}
            loading={employeesQuery.isLoading}
            placeholder="All custodians"
            searchPlaceholder="Search employee or Unassigned"
          />
        </div>

        <label className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-sm border border-control bg-surface px-2.5 text-table text-ink">
          <Switch
            aria-label="Warranty expiring within 30 days"
            checked={Boolean(filters.warranty_expiring_within_days)}
            onCheckedChange={(checked) =>
              setFilter('warranty_expiring_within_days', checked ? '30' : '')
            }
          />
          <span className="whitespace-nowrap text-caption font-medium text-secondary">
            Warranty expiring (30d)
          </span>
        </label>

        <div className="w-full sm:w-[192px]">
          <Select
            aria-label="Sort assets"
            value={sortSelectValue}
            onValueChange={(value) => {
              const [nextSort, nextOrder] = value.split(':') as [string, SortOrder];
              if (nextSort && (nextOrder === 'asc' || nextOrder === 'desc')) {
                setSort(nextSort, nextOrder);
              }
            }}
            options={SORT_MENU_OPTIONS}
          />
        </div>
      </FilterBar>

      {printMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-hairline bg-surface px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-4">
            <Checkbox
              checked={pageSelectionState}
              ariaLabel="Select all assets on this page"
              label={`Select all ${assets.length} on this page`}
              onCheckedChange={(checked) =>
                updateSelectedAssets(
                  assets.map((asset) => asset.id),
                  checked,
                )
              }
            />
            <span className="font-mono text-caption tabular-nums text-secondary">
              {selectedAssetIds.size} selected
            </span>
          </div>
          <Button
            variant="primary"
            size="sm"
            disabled={selectedAssetIds.size === 0}
            loading={printingLabels}
            leftIcon={<Printer size={13} strokeWidth={1.5} />}
            onClick={() => void printSelectedLabels()}
          >
            Print selected
          </Button>
        </div>
      )}

      <div className="rounded-md border border-hairline bg-surface">
        <DataTable
          columns={visibleColumns}
          rows={assets}
          getRowKey={(row) => row.id}
          loading={assetsQuery.isLoading}
          error={errorMessage}
          onRetry={() => void assetsQuery.refetch()}
          sort={resolvedSort}
          order={order}
          onSortChange={setSort}
          onRowClick={(row) => navigate(`/assets/${row.id}`)}
          meta={meta}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          emptyState={
            hasActiveFilters ? (
              <EmptyState
                icon={Laptop}
                title="No assets match these filters."
                description="Try clearing search criteria, custodian filters, or warranty toggles."
                action={
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Laptop}
                title="No assets registered yet."
                description="Add your first hardware asset to start tracking assignments and warranties."
                action={
                  canWrite ? (
                    <Button variant="primary" onClick={() => navigate('/assets/new')}>
                      New asset
                    </Button>
                  ) : undefined
                }
              />
            )
          }
        />
      </div>

      <AssignAssetDialog
        asset={assignTarget}
        open={assignTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setAssignTarget(null);
        }}
      />

      <UnassignAssetDialog
        asset={unassignTarget}
        open={unassignTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setUnassignTarget(null);
        }}
      />
    </div>
  );
}
