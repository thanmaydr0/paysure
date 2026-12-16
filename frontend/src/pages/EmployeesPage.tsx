import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, MoreHorizontal, Pencil, Plus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { employeesApi } from '@/api';
import { useCan } from '@/auth/auth-context';
import { EmployeeDrawer } from '@/components/employees/EmployeeDrawer';
import {
  Button,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  FilterBar,
  IconButton,
  PageHeader,
  Select,
  StatusDot,
  getStatusTone,
  type DataTableColumn,
} from '@/components/ui';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { useCsvExport } from '@/hooks/useCsvExport';
import { ApiError } from '@/lib/api';
import type { Employee, EmployeeListParams, EmploymentStatus } from '@/types/api';

const EMPLOYEE_FILTER_DEFAULTS = {
  filters: {
    department: '',
    status: '',
  },
  defaultSort: 'employee_name',
  defaultOrder: 'asc' as const,
  defaultPageSize: 25,
};

const ALLOWED_SORTS = new Set(['employee_name', 'employee_id', 'department', 'created_at']);

export function EmployeesPage() {
  const canWrite = useCan('write');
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
  } = useUrlFilters(EMPLOYEE_FILTER_DEFAULTS);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [highlightedEmployeeId, setHighlightedEmployeeId] = useState<number | null>(null);

  useEffect(() => {
    if (highlightedEmployeeId === null) return;
    const timer = setTimeout(() => setHighlightedEmployeeId(null), 3000);
    return () => clearTimeout(timer);
  }, [highlightedEmployeeId]);

  const queryParams: EmployeeListParams = {
    page,
    page_size: pageSize,
    q: q || undefined,
    department: filters.department || undefined,
    status: (filters.status || undefined) as EmploymentStatus | undefined,
    sort: (ALLOWED_SORTS.has(sort) ? sort : 'employee_name') as EmployeeListParams['sort'],
    order,
  };

  const employeesQuery = useQuery({
    queryKey: ['employees', 'list', queryParams],
    queryFn: ({ signal }) => employeesApi.list(queryParams, signal),
  });

  const departmentsQuery = useQuery({
    queryKey: ['employees', 'departments'],
    queryFn: ({ signal }) => employeesApi.departments(signal),
  });

  const employees = employeesQuery.data?.data ?? [];
  const meta = employeesQuery.data?.meta;
  const departments = departmentsQuery.data?.data ?? [];

  function openCreateDrawer() {
    setSelectedEmployee(null);
    setDrawerOpen(true);
  }

  function openEmployeeDrawer(employee: Employee) {
    setSelectedEmployee(employee);
    setDrawerOpen(true);
  }

  const columns: DataTableColumn<Employee>[] = [
    {
      key: 'employee_id',
      header: 'Employee ID',
      mono: true,
      sortable: true,
      sortKey: 'employee_id',
      mobileRole: 'meta',
      render: (row) => <span className="font-mono font-medium text-ink">{row.employee_id}</span>,
    },
    {
      key: 'employee_name',
      header: 'Name',
      sortable: true,
      sortKey: 'employee_name',
      mobileRole: 'primary',
      render: (row) => <span className="font-medium text-ink">{row.employee_name}</span>,
    },
    {
      key: 'email',
      header: 'Email',
      mobileRole: 'meta',
      render: (row) => <span className="text-secondary">{row.email}</span>,
    },
    {
      key: 'department',
      header: 'Department',
      sortable: true,
      sortKey: 'department',
      mobileRole: 'meta',
      render: (row) => row.department,
    },
    {
      key: 'employment_status',
      header: 'Status',
      mobileRole: 'status',
      render: (row) => (
        <StatusDot tone={getStatusTone(row.employment_status)} label={row.employment_status} />
      ),
    },
    {
      key: 'assigned_asset_count',
      header: 'Assets held',
      align: 'right',
      mono: true,
      mobileRole: 'hidden',
      render: (row) =>
        row.assigned_asset_count > 0 ? (
          <Link
            to={`/assets?assigned_employee_id=${row.id}`}
            onClick={(event) => event.stopPropagation()}
            className="font-mono font-medium tabular-nums text-accent hover:underline"
          >
            {row.assigned_asset_count}
          </Link>
        ) : (
          <span className="font-mono tabular-nums text-secondary">0</span>
        ),
    },
  ];

  if (canWrite) {
    columns.push({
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
              aria-label={`Actions for ${row.employee_name}`}
              onClick={(event) => event.stopPropagation()}
            >
              <MoreHorizontal size={15} strokeWidth={1.5} />
            </IconButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => openEmployeeDrawer(row)}>
              <Pencil size={14} strokeWidth={1.5} className="text-secondary" />
              <span>Edit</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    });
  }

  const errorMessage =
    employeesQuery.error instanceof ApiError
      ? employeesQuery.error.message
      : employeesQuery.error instanceof Error
        ? employeesQuery.error.message
        : null;

  const emptyState = hasActiveFilters ? (
    <EmptyState
      icon={Users}
      title="No employees match these filters."
      description="Clear active search or department filters to see the full directory."
      action={
        <Button variant="secondary" size="sm" onClick={clearFilters}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Users}
      title="No employees yet"
      description="Add your first employee to start assigning assets."
      action={
        canWrite ? (
          <Button
            variant="primary"
            leftIcon={<Plus size={14} strokeWidth={1.5} />}
            onClick={openCreateDrawer}
          >
            Add employee
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Employees"
        description="Staff directory, department structure, and IT assets currently held."
        actions={
          <>
            <Button
              variant="secondary"
              loading={csvExport.isDownloading}
              data-slot="employees-export-csv"
              leftIcon={<Download size={14} strokeWidth={1.5} />}
              onClick={() =>
                void csvExport.download(
                  () => employeesApi.exportCsv({ ...queryParams }),
                  'Employees',
                )
              }
            >
              Export CSV
            </Button>
            {canWrite && (
              <Button
                variant="primary"
                leftIcon={<Plus size={14} strokeWidth={1.5} />}
                onClick={openCreateDrawer}
              >
                Add employee
              </Button>
            )}
          </>
        }
      />

      <FilterBar
        searchValue={q}
        onSearchChange={setSearch}
        searchPlaceholder="Search name, ID, or email"
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearFilters}
      >
        <div className="w-full sm:w-[190px]">
          <Select
            aria-label="Filter by department"
            value={filters.department}
            onValueChange={(value) => setFilter('department', value)}
            options={[
              { value: '', label: 'All departments' },
              ...departments.map((dept) => ({ value: dept, label: dept })),
            ]}
          />
        </div>

        <div className="w-full sm:w-[160px]">
          <Select
            aria-label="Filter by status"
            value={filters.status}
            onValueChange={(value) => setFilter('status', value)}
            options={[
              { value: '', label: 'All statuses' },
              { value: 'Active', label: 'Active' },
              { value: 'Inactive', label: 'Inactive' },
            ]}
          />
        </div>
      </FilterBar>

      <DataTable
        columns={columns}
        rows={employees}
        getRowKey={(row) => row.id}
        loading={employeesQuery.isLoading}
        error={errorMessage}
        onRetry={() => void employeesQuery.refetch()}
        sort={sort}
        order={order}
        onSortChange={setSort}
        onRowClick={openEmployeeDrawer}
        getRowClassName={(row) =>
          row.id === highlightedEmployeeId ? 'bg-accent-tint/55' : undefined
        }
        emptyState={emptyState}
        meta={meta}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <EmployeeDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        employee={selectedEmployee}
        departments={departments}
        onCreated={(created) => setHighlightedEmployeeId(created.id)}
      />
    </div>
  );
}
