import { useMemo, useState } from 'react';
import { Boxes, Download, Laptop, MoreHorizontal, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Badge,
  Button,
  CHART_AXIS_LINE,
  CHART_AXIS_TICK,
  CHART_GRID_PROPS,
  CHART_PALETTE,
  ChartLegend,
  ChartTooltip,
  Checkbox,
  Combobox,
  ConfirmDialog,
  CurrencyInput,
  DataTable,
  DatePicker,
  Dialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  ErrorState,
  FilterBar,
  FormField,
  IconButton,
  Input,
  KeyValue,
  MoneyText,
  PageHeader,
  Panel,
  Select,
  Skeleton,
  Spinner,
  StatusDot,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  getStatusTone,
  useToast,
  type ComboboxOption,
  type DataTableColumn,
} from '@/components/ui';
import { Textarea } from '@/components/ui/Textarea';
import { formatDate, formatINR, formatPercent, formatRelativeDays } from '@/lib/format';
import type { SortOrder } from '@/types/api';

interface KitAssetRow {
  id: number;
  code: string;
  name: string;
  category: string;
  custodian: string;
  purchasePrice: string;
  warrantyDate: string;
  status: string;
}

const SAMPLE_ROWS: KitAssetRow[] = [
  {
    id: 1,
    code: 'AST-0042',
    name: 'ThinkPad T14 Gen 4',
    category: 'Laptop',
    custodian: 'Priya Nair',
    purchasePrice: '120000.00',
    warrantyDate: '2027-01-15',
    status: 'Assigned',
  },
  {
    id: 2,
    code: 'AST-0043',
    name: 'MacBook Air M3',
    category: 'Laptop',
    custodian: 'Aarav Menon',
    purchasePrice: '144000.00',
    warrantyDate: '2027-03-08',
    status: 'Available',
  },
  {
    id: 3,
    code: 'AST-0044',
    name: 'Dell Precision 3460',
    category: 'Desktop',
    custodian: 'Unassigned',
    purchasePrice: '96500.00',
    warrantyDate: '2026-12-28',
    status: 'Under Maintenance',
  },
  {
    id: 4,
    code: 'AST-0045',
    name: 'Google Pixel 6a',
    category: 'Mobile Phone',
    custodian: 'Unassigned',
    purchasePrice: '28000.00',
    warrantyDate: '2025-11-10',
    status: 'Retired',
  },
];

const EMPLOYEE_OPTIONS: ComboboxOption[] = [
  { value: '1', label: 'Priya Nair', secondaryText: 'PA-1012 · Engineering' },
  { value: '2', label: 'Aarav Menon', secondaryText: 'PA-1001 · Engineering' },
  { value: '3', label: 'Diya Shah', secondaryText: 'PA-1002 · Finance' },
  { value: '4', label: 'Kabir Rao', secondaryText: 'PA-1003 · Operations' },
  { value: '5', label: 'Ishaan Sen (Inactive)', secondaryText: 'PA-1007 · Sales', disabled: true },
];

const CHART_DATA = [
  { category: 'Cloud', monthly: 30000 },
  { category: 'Workspace', monthly: 24000 },
  { category: 'Dev Tools', monthly: 18000 },
  { category: 'Security', monthly: 12000 },
  { category: 'AI', monthly: 9500 },
];

const TOKEN_SWATCHES = [
  { name: 'Canvas', hex: '#F6F5F1', cls: 'bg-canvas' },
  { name: 'Surface', hex: '#FFFFFF', cls: 'bg-surface' },
  { name: 'Subtle', hex: '#FBFAF7', cls: 'bg-subtle' },
  { name: 'Border', hex: '#E4E1D8', cls: 'bg-hairline' },
  { name: 'Ink', hex: '#1B1B18', cls: 'bg-ink' },
  { name: 'Secondary', hex: '#5F5C53', cls: 'bg-secondary' },
  { name: 'Accent', hex: '#0F5C54', cls: 'bg-accent' },
  { name: 'OK', hex: '#2F6B3F', cls: 'bg-ok' },
  { name: 'Warn', hex: '#9A6200', cls: 'bg-warn' },
  { name: 'Danger', hex: '#A32C2C', cls: 'bg-danger' },
  { name: 'Info', hex: '#2D5A7B', cls: 'bg-info' },
];

export function ComponentKitPage() {
  const toast = useToast();

  const [selectValue, setSelectValue] = useState('Laptop');
  const [comboValue, setComboValue] = useState('1');
  const [dateValue, setDateValue] = useState('2027-01-15');
  const [currencyValue, setCurrencyValue] = useState('120000.00');
  const [checkedA, setCheckedA] = useState(true);
  const [checkedB, setCheckedB] = useState(false);
  const [switchOn, setSwitchOn] = useState(true);
  const [switchOff, setSwitchOff] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState('code');
  const [order, setOrder] = useState<SortOrder>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [tableTab, setTableTab] = useState('populated');

  const [confirmPrimaryOpen, setConfirmPrimaryOpen] = useState(false);
  const [confirmDangerOpen, setConfirmDangerOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = SAMPLE_ROWS.filter((row) => {
      const matchesQ =
        !q ||
        row.code.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        row.custodian.toLowerCase().includes(q);
      const matchesStatus = !statusFilter || row.status === statusFilter;
      return matchesQ && matchesStatus;
    });

    return [...list].sort((a, b) => {
      const dir = order === 'asc' ? 1 : -1;
      if (sort === 'purchasePrice') {
        return (Number(a.purchasePrice) - Number(b.purchasePrice)) * dir;
      }
      if (sort === 'name') {
        return a.name.localeCompare(b.name) * dir;
      }
      return a.code.localeCompare(b.code) * dir;
    });
  }, [order, searchQuery, sort, statusFilter]);

  const columns: DataTableColumn<KitAssetRow>[] = [
    {
      key: 'code',
      header: 'Asset ID',
      mono: true,
      sortable: true,
      mobileRole: 'primary',
      render: (row) => <span className="font-mono font-medium text-ink">{row.code}</span>,
    },
    {
      key: 'name',
      header: 'Asset name',
      sortable: true,
      mobileRole: 'meta',
      render: (row) => row.name,
    },
    {
      key: 'category',
      header: 'Category',
      mobileRole: 'meta',
      render: (row) => <span className="text-secondary">{row.category}</span>,
    },
    {
      key: 'custodian',
      header: 'Custodian',
      mobileRole: 'hidden',
      render: (row) => (
        <span className={row.custodian === 'Unassigned' ? 'text-secondary' : 'text-ink'}>
          {row.custodian}
        </span>
      ),
    },
    {
      key: 'purchasePrice',
      header: 'Purchase price',
      align: 'right',
      mono: true,
      sortable: true,
      mobileRole: 'meta',
      render: (row) => <MoneyText value={row.purchasePrice} />,
    },
    {
      key: 'warrantyDate',
      header: 'Warranty',
      align: 'right',
      mono: true,
      mobileRole: 'hidden',
      render: (row) => formatDate(row.warrantyDate),
    },
    {
      key: 'status',
      header: 'Status',
      mobileRole: 'status',
      render: (row) => <StatusDot tone={getStatusTone(row.status)} label={row.status} />,
    },
  ];

  const hasActiveFilters = Boolean(searchQuery.trim() || statusFilter);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="border-b border-hairline bg-subtle px-4 py-2.5 sm:px-8">
        <div className="mx-auto flex max-w-workspace items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-[14px] font-semibold text-ink">PayAssured Design Kit</span>
            <Badge tone="accent">Dev only</Badge>
          </div>
          <Link to="/" className="text-caption font-medium text-accent hover:text-accent-hover">
            Return to workspace
          </Link>
        </div>
      </div>

      <main className="mx-auto max-w-workspace space-y-6 px-4 py-6 sm:px-8">
        <PageHeader
          title="Component & Token Reference"
          description="Every PayAssured UI primitive, ledger state, and semantic surface rendered against docs/DESIGN.md."
          actions={
            <>
              <Button
                variant="secondary"
                leftIcon={<Download size={14} strokeWidth={1.5} />}
                onClick={() =>
                  toast.success('Export queued', 'CSV snapshot generated for 14 assets.')
                }
              >
                Export CSV
              </Button>
              <Button
                variant="primary"
                leftIcon={<Plus size={14} strokeWidth={1.5} />}
                onClick={() => setModalOpen(true)}
              >
                New asset
              </Button>
            </>
          }
        />

        {/* 1. Tokens & Typography */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Panel
            title="Colour Tokens"
            description="Warm paper neutrals, one deep teal accent, desaturated semantics."
            className="lg:col-span-7"
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {TOKEN_SWATCHES.map((swatch) => (
                <div key={swatch.name} className="rounded-sm border border-hairline bg-surface p-2">
                  <div className={`h-8 w-full rounded-sm border border-hairline ${swatch.cls}`} />
                  <p className="mt-1.5 text-caption font-medium text-ink">{swatch.name}</p>
                  <p className="font-mono text-[11px] text-secondary">{swatch.hex}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel
            title="Type Scale & Tabular Numbers"
            description="Self-hosted IBM Plex Sans & IBM Plex Mono."
            className="lg:col-span-5"
          >
            <div className="space-y-3">
              <div>
                <p className="text-caption text-secondary">KPI figure (28px, weight 600)</p>
                <p className="font-mono text-kpi font-semibold tabular-nums text-ink">
                  {formatINR('264000.00', { hideZeroDecimals: true })}
                </p>
              </div>
              <div className="border-t border-hairline pt-2.5">
                <p className="text-caption text-secondary">Page title (20px, weight 600)</p>
                <p className="text-title font-semibold text-ink">IT Asset Inventory</p>
              </div>
              <div className="border-t border-hairline pt-2.5">
                <p className="text-caption text-secondary">Table body (13px) &amp; mono codes</p>
                <p className="text-table text-ink">
                  <span className="font-mono">AST-0042</span> · ThinkPad T14 ·{' '}
                  <MoneyText value="120000.00" /> · {formatRelativeDays(9)}
                </p>
              </div>
            </div>
          </Panel>
        </div>

        {/* 2. Buttons & IconButtons */}
        <Panel
          title="Buttons & Icon Actions"
          description="Variants, sizes, disabled state, and width-preserving loading spinners."
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary">Primary action</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Retire asset</Button>
              <Button variant="primary" loading>
                Primary action
              </Button>
              <Button variant="secondary" disabled>
                Disabled
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 border-t border-hairline pt-4">
              <Button variant="secondary" size="sm">
                Small (28px)
              </Button>
              <Button variant="secondary" size="md">
                Medium (34px)
              </Button>
              <Button variant="secondary" size="lg">
                Large (40px)
              </Button>
              <IconButton variant="secondary" size="sm" aria-label="Refresh list">
                <RefreshCw size={14} strokeWidth={1.5} />
              </IconButton>
              <IconButton variant="ghost" size="md" aria-label="More options">
                <MoreHorizontal size={16} strokeWidth={1.5} />
              </IconButton>
              <IconButton variant="danger" size="md" aria-label="Delete item">
                <Trash2 size={15} strokeWidth={1.5} />
              </IconButton>
              <IconButton variant="secondary" size="md" loading aria-label="Loading action">
                <RefreshCw size={15} strokeWidth={1.5} />
              </IconButton>
            </div>
          </div>
        </Panel>

        {/* 3. Form Controls */}
        <Panel
          title="Form Controls & Validation"
          description="4px control radius, 3:1 control borders, accessible FormField wiring."
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <FormField label="Asset code" required hint="Must be unique across inventory.">
              <Input mono defaultValue="AST-0042" placeholder="AST-0001" />
            </FormField>

            <FormField label="Serial number" required error="Serial number cannot be empty.">
              <Input mono defaultValue="" placeholder="Enter manufacturer serial" />
            </FormField>

            <FormField label="Disabled field">
              <Input disabled defaultValue="Available" />
            </FormField>

            <FormField label="Category">
              <Select
                value={selectValue}
                onValueChange={setSelectValue}
                options={[
                  { value: 'Laptop', label: 'Laptop' },
                  { value: 'Desktop', label: 'Desktop' },
                  { value: 'Monitor', label: 'Monitor' },
                  { value: 'Networking Equipment', label: 'Networking Equipment' },
                ]}
              />
            </FormField>

            <FormField label="Assign to employee" hint="Searchable picker excludes inactive staff.">
              <Combobox
                value={comboValue}
                onValueChange={setComboValue}
                options={EMPLOYEE_OPTIONS}
                placeholder="Select active employee"
              />
            </FormField>

            <FormField label="Purchase price (INR)">
              <CurrencyInput value={currencyValue} onValueChange={setCurrencyValue} />
            </FormField>

            <FormField label="Warranty expiry date">
              <DatePicker value={dateValue} onChange={(e) => setDateValue(e.target.value)} />
            </FormField>

            <FormField label="Notes" className="md:col-span-2">
              <Textarea
                rows={2}
                defaultValue="Issued with USB-C charger and docking station."
                placeholder="Optional operational notes"
              />
            </FormField>
          </div>

          <div className="mt-5 flex flex-wrap gap-6 border-t border-hairline pt-4">
            <Checkbox
              checked={checkedA}
              onCheckedChange={setCheckedA}
              label="Auto-renewal enabled"
              description="Informational flag only."
            />
            <Checkbox
              checked="indeterminate"
              onCheckedChange={() => {}}
              label="Partial selection"
            />
            <Checkbox checked={checkedB} onCheckedChange={setCheckedB} disabled label="Disabled" />
            <Switch
              checked={switchOn}
              onCheckedChange={setSwitchOn}
              label="Email reminders active"
            />
            <Switch checked={switchOff} onCheckedChange={setSwitchOff} disabled label="Locked" />
          </div>
        </Panel>

        {/* 4. Statuses, Badges, MoneyText, Skeletons */}
        <Panel
          title="Status Dots, Badges & Formatting"
          description="6px semantic dots with text labels. Compact INR values expose exact amounts in a tooltip."
        >
          <div className="flex flex-wrap items-center gap-5">
            <StatusDot tone="ok" label="Available" />
            <StatusDot tone="info" label="Assigned" />
            <StatusDot tone="warn" label="Under Maintenance" />
            <StatusDot tone="neutral" label="Retired" />
            <StatusDot tone="danger" label="Overdue" />
            <StatusDot tone="warn" label="Expiring soon" bordered />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-hairline pt-4">
            <Badge tone="neutral">Viewer</Badge>
            <Badge tone="accent">Manager</Badge>
            <Badge tone="ok">Active</Badge>
            <Badge tone="warn">Due soon</Badge>
            <Badge tone="danger">Expired</Badge>
            <Badge tone="info">Quarterly</Badge>
            <span className="ml-2 text-table text-secondary">
              Exact: <MoneyText value="264000.00" /> · Compact:{' '}
              <MoneyText value="264000.00" compact /> · Utilization:{' '}
              <span className="font-mono tabular-nums text-ink">{formatPercent(48.5)}</span>
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-6 border-t border-hairline pt-4">
            <div className="flex items-center gap-2 text-table text-secondary">
              <Spinner size="sm" className="text-accent" />
              <Spinner size="md" className="text-accent" />
              <Spinner size="lg" className="text-accent" />
              <span>Inline spinners</span>
            </div>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-4 w-20" />
            </div>
          </div>
        </Panel>

        {/* 5. FilterBar & DataTable in Populated / Loading / Empty / Error states */}
        <Panel
          title="DataTable & FilterBar States"
          description="40px rows, sticky header, sortable aria-sort headers, skeleton rows, stacked mobile layout (<640px)."
          noPadding
        >
          <div className="p-4 pb-0">
            <Tabs value={tableTab} onValueChange={setTableTab}>
              <TabsList aria-label="Table state preview">
                <TabsTrigger value="populated">Populated ({filteredRows.length})</TabsTrigger>
                <TabsTrigger value="loading">Loading skeleton</TabsTrigger>
                <TabsTrigger value="empty">Empty state</TabsTrigger>
                <TabsTrigger value="error">Error state</TabsTrigger>
              </TabsList>

              <TabsContent value="populated" className="space-y-3 pb-4">
                <FilterBar
                  searchValue={searchQuery}
                  onSearchChange={setSearchQuery}
                  searchPlaceholder="Search asset ID, name, or person"
                  hasActiveFilters={hasActiveFilters}
                  onClearFilters={() => {
                    setSearchQuery('');
                    setStatusFilter('');
                  }}
                >
                  <div className="w-full sm:w-[180px]">
                    <Select
                      aria-label="Filter by status"
                      value={statusFilter}
                      onValueChange={setStatusFilter}
                      options={[
                        { value: '', label: 'All statuses' },
                        { value: 'Available', label: 'Available' },
                        { value: 'Assigned', label: 'Assigned' },
                        { value: 'Under Maintenance', label: 'Under Maintenance' },
                        { value: 'Retired', label: 'Retired' },
                      ]}
                    />
                  </div>
                </FilterBar>

                <DataTable
                  columns={columns}
                  rows={filteredRows}
                  getRowKey={(row) => row.id}
                  sort={sort}
                  order={order}
                  onSortChange={(nextSort, nextOrder) => {
                    setSort(nextSort);
                    setOrder(nextOrder);
                  }}
                  onRowClick={(row) =>
                    toast.success(`${row.code} selected`, `${row.name} (${row.status})`)
                  }
                  emptyState={
                    <EmptyState
                      icon={Boxes}
                      title="No assets match these filters"
                      description="Clear active search or status filters to view the full register."
                      action={
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setSearchQuery('');
                            setStatusFilter('');
                          }}
                        >
                          Clear filters
                        </Button>
                      }
                    />
                  }
                  meta={{
                    page,
                    page_size: pageSize,
                    total: 28,
                    total_pages: 2,
                  }}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                />
              </TabsContent>

              <TabsContent value="loading" className="pb-4">
                <DataTable
                  columns={columns}
                  rows={[]}
                  getRowKey={(row) => row.id}
                  loading
                  skeletonRows={4}
                />
              </TabsContent>

              <TabsContent value="empty" className="pb-4">
                <DataTable
                  columns={columns}
                  rows={[]}
                  getRowKey={(row) => row.id}
                  emptyState={
                    <EmptyState
                      icon={Laptop}
                      title="No assets match these filters."
                      description="Adjust the category or clear filters to inspect all inventory items."
                      action={
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setTableTab('populated')}
                        >
                          Reset view
                        </Button>
                      }
                    />
                  }
                />
              </TabsContent>

              <TabsContent value="error" className="pb-4">
                <ErrorState
                  title="Could not load asset inventory"
                  message="The API timed out while querying PostgreSQL."
                  hint="Retry the request or verify backend connectivity."
                  onRetry={() => toast.success('Retried request', 'Connection restored.')}
                />
              </TabsContent>
            </Tabs>
          </div>
        </Panel>

        {/* 6. KeyValue & Muted Chart */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Panel
            title="KeyValue Detail Panel"
            description="Structured definition list for asset and subscription detail views."
            className="lg:col-span-6"
          >
            <KeyValue
              items={[
                { label: 'Asset ID', value: 'AST-0042', mono: true },
                { label: 'Status', value: <StatusDot tone="info" label="Assigned" /> },
                { label: 'Serial number', value: 'PF4K-9821-T14', mono: true },
                { label: 'Custodian', value: 'Priya Nair (PA-1012)' },
                { label: 'Purchase price', value: <MoneyText value="120000.00" />, mono: true },
                { label: 'Warranty expiry', value: formatDate('2027-01-15'), mono: true },
                {
                  label: 'Notes',
                  value: 'Assigned with 65W USB-C power adapter and sleeve.',
                  fullWidth: true,
                },
              ]}
            />
          </Panel>

          <Panel
            title="Monthly Spend by Category"
            description="Muted categorical palette, hairline dashed gridlines, custom tooltip."
            className="lg:col-span-6"
            actions={
              <ChartLegend items={[{ label: 'Monthly equivalent', color: CHART_PALETTE[0] }]} />
            }
          >
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={CHART_DATA} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...CHART_GRID_PROPS} />
                  <XAxis
                    dataKey="category"
                    interval={0}
                    tick={CHART_AXIS_TICK}
                    axisLine={CHART_AXIS_LINE}
                    tickLine={false}
                  />
                  <YAxis
                    tick={CHART_AXIS_TICK}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`}
                  />
                  <RechartsTooltip
                    cursor={{ fill: '#FBFAF7' }}
                    content={({ active, label, payload }) => (
                      <ChartTooltip
                        active={active}
                        label={label !== undefined ? String(label) : undefined}
                        payload={payload?.map((item) => ({
                          name: 'Monthly',
                          value: item.value as number | string | undefined,
                          color: CHART_PALETTE[0],
                        }))}
                        formatValue={(val) => formatINR(val)}
                      />
                    )}
                  />
                  <Bar
                    dataKey="monthly"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={36}
                    isAnimationActive={false}
                  >
                    {CHART_DATA.map((entry, idx) => (
                      <Cell key={entry.category} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>

        {/* 7. Overlays & Toasts */}
        <Panel
          title="Dialogs, Menus, Tooltips & Toasts"
          description="Radix-backed floating layers with 120ms ease-out entrance and strict focus trapping."
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" onClick={() => setConfirmPrimaryOpen(true)}>
              Confirm renewal
            </Button>
            <Button variant="danger" onClick={() => setConfirmDangerOpen(true)}>
              Destructive confirm
            </Button>
            <Button variant="secondary" onClick={() => setModalOpen(true)}>
              Open modal dialog
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger>
                <Button
                  variant="secondary"
                  rightIcon={<MoreHorizontal size={14} strokeWidth={1.5} />}
                >
                  Row actions
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>AST-0042</DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() => toast.success('Asset AST-0042 assigned to Priya Nair.')}
                >
                  Assign employee
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setModalOpen(true)}>
                  Edit details
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem tone="danger" onSelect={() => setConfirmDangerOpen(true)}>
                  Retire asset
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Tooltip content="Exact INR: ₹2,64,000.00 (updated in IST)">
              <Button variant="ghost">Hover or focus for tooltip</Button>
            </Tooltip>

            <Button
              variant="secondary"
              onClick={() =>
                toast.success(
                  'Asset AST-0042 assigned to Priya Nair.',
                  'Assignment history entry recorded.',
                )
              }
            >
              Trigger success toast
            </Button>

            <Button
              variant="secondary"
              onClick={() =>
                toast.error('Assignment rejected', 'Inactive employees cannot receive assets.')
              }
            >
              Trigger error toast
            </Button>
          </div>
        </Panel>
      </main>

      <ConfirmDialog
        open={confirmPrimaryOpen}
        onOpenChange={setConfirmPrimaryOpen}
        title="Confirm subscription renewal"
        description="This advances Google Workspace next renewal date by one monthly billing cycle and writes an entry to renewal history."
        confirmLabel="Record renewal"
        onConfirm={() => {
          setConfirmPrimaryOpen(false);
          toast.success('Renewal recorded', 'Next renewal date advanced to 19 Jan 2027.');
        }}
      />

      <ConfirmDialog
        open={confirmDangerOpen}
        onOpenChange={setConfirmDangerOpen}
        tone="danger"
        title="Retire asset AST-0042"
        description="Retiring an assigned asset automatically unassigns Priya Nair and logs an unassignment history event."
        confirmLabel="Retire asset"
        onConfirm={() => {
          setConfirmDangerOpen(false);
          toast.success('Asset AST-0042 retired.');
        }}
      />

      <Dialog
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="Edit asset metadata"
        description="Dialog layout with hairline header/footer and Escape dismissal."
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setModalOpen(false);
                toast.success('Changes saved.');
              }}
            >
              Save changes
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Asset name" required>
            <Input defaultValue="ThinkPad T14 Gen 4" />
          </FormField>
          <FormField label="Purchase price (INR)" required>
            <CurrencyInput value={currencyValue} onValueChange={setCurrencyValue} />
          </FormField>
        </div>
      </Dialog>
    </div>
  );
}
