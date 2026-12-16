import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assetsApi, employeesApi } from '@/api';
import { AuthContext, type AuthContextValue } from '@/auth/auth-context';
import { ToastProvider, TooltipProvider } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { EmployeesPage } from '@/pages/EmployeesPage';
import type { AuthUser, Employee, EmployeeDetail } from '@/types/api';
import { EmployeeDrawer } from './EmployeeDrawer';
import { employeeFormSchema } from './employee-schema';

const SAMPLE_EMPLOYEE: Employee = {
  id: 1,
  employee_id: 'PA-1001',
  employee_name: 'Aarav Menon',
  email: 'aarav.menon@example.test',
  department: 'Engineering',
  employment_status: 'Active',
  created_at: '2026-01-01T00:00:00+05:30',
  updated_at: '2026-01-01T00:00:00+05:30',
  assigned_asset_count: 1,
};

const SAMPLE_DETAIL: EmployeeDetail = {
  ...SAMPLE_EMPLOYEE,
  assigned_assets: [
    {
      id: 1,
      asset_code: 'AST-001',
      asset_name: 'Engineering laptop',
      asset_category: 'Laptop',
      assigned_since: '2026-11-25T10:00:00+05:30',
    },
  ],
  counts: { assigned_assets: 1 },
};

function renderWithProviders(ui: React.ReactNode, role: AuthUser['role'] = 'manager') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const authValue: AuthContextValue = {
    user: { id: 1, email: 'manager@example.test', full_name: 'Manager', role },
    isLoading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    refreshUser: vi.fn(),
  };

  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={authValue}>
        <TooltipProvider>
          <ToastProvider>
            <MemoryRouter>{ui}</MemoryRouter>
          </ToastProvider>
        </TooltipProvider>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe('employeeFormSchema validation', () => {
  it('mirrors backend validation rules and exact error messages', () => {
    const invalid = employeeFormSchema.safeParse({
      employee_name: ' Priya Nair ',
      employee_id: 'bad id!',
      email: 'not-an-email',
      department: '   ',
      employment_status: 'Active',
    });

    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      const messages = invalid.error.issues.map((i) => i.message);
      expect(messages).toContain('Employee name cannot have leading or trailing whitespace');
      expect(messages).toContain(
        'Employee ID must contain 2-32 letters, digits, hyphens or underscores',
      );
      expect(messages).toContain('Enter a valid email address');
      expect(messages).toContain('Department is required');
    }

    const valid = employeeFormSchema.safeParse({
      employee_name: 'Priya Nair',
      employee_id: ' EMP-014 ',
      email: ' priya@example.test ',
      department: ' Platform ',
      employment_status: 'Active',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.employee_id).toBe('EMP-014');
      expect(valid.data.email).toBe('priya@example.test');
      expect(valid.data.department).toBe('Platform');
    }
  });
});

describe('EmployeeDrawer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates fields, maps server 409 duplicate errors, and creates with custom department', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const createSpy = vi
      .spyOn(employeesApi, 'create')
      .mockRejectedValueOnce(
        new ApiError({
          status: 409,
          code: 'uniqueness_conflict',
          message: 'An employee with this employee ID already exists',
          details: [
            { field: 'employee_id', message: 'An employee with this employee ID already exists' },
          ],
        }),
      )
      .mockResolvedValueOnce({
        data: {
          ...SAMPLE_EMPLOYEE,
          id: 99,
          employee_id: 'EMP-014',
          employee_name: 'Priya Nair',
          email: 'priya.nair@example.test',
          department: 'Platform',
          assigned_asset_count: 0,
        },
      });

    renderWithProviders(
      <EmployeeDrawer
        open
        onOpenChange={vi.fn()}
        employee={null}
        departments={['Engineering', 'Finance']}
        onCreated={onCreated}
      />,
    );

    // Submit blank triggers client validation
    await user.click(screen.getByRole('button', { name: 'Create employee' }));
    expect(
      await screen.findByText('Employee name must be at least 2 characters'),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Employee Name/i), 'Priya Nair');
    await user.type(screen.getByLabelText(/Employee ID/i), 'EMP-014');
    await user.type(screen.getByLabelText(/Email/i), 'priya.nair@example.test');

    // Open Department combobox and enter a new department
    await user.click(screen.getByRole('combobox', { name: /Department/i }));
    await user.type(screen.getByPlaceholderText('Search or type new department'), 'Platform');
    await user.click(screen.getByRole('option', { name: /Use "Platform"/i }));

    // First submit returns 409 mapped onto employee_id field
    await user.click(screen.getByRole('button', { name: 'Create employee' }));
    expect(
      await screen.findByText('An employee with this employee ID already exists'),
    ).toBeInTheDocument();

    // Second submit succeeds
    await user.click(screen.getByRole('button', { name: 'Create employee' }));
    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Employee EMP-014 created.')).toBeInTheDocument();
    expect(onCreated).toHaveBeenCalled();
  });

  it('shows held assets, supports unassign, and displays 409 asset links on Inactive conflict', async () => {
    const user = userEvent.setup();
    vi.spyOn(employeesApi, 'get').mockResolvedValue({ data: SAMPLE_DETAIL });
    vi.spyOn(employeesApi, 'update').mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'employee_has_assigned_assets',
        message: 'Employee cannot be made inactive while holding assets: AST-001',
        details: [
          {
            field: 'employment_status',
            message: 'Employee cannot be made inactive while holding assets: AST-001',
          },
        ],
      }),
    );
    const unassignSpy = vi.spyOn(assetsApi, 'unassign').mockResolvedValueOnce({
      data: {
        id: 1,
        asset_code: 'AST-001',
        asset_name: 'Engineering laptop',
        asset_category: 'Laptop',
        brand: 'Lenovo',
        model: 'ThinkPad T14',
        serial_number: 'T14-A1',
        purchase_date: '2025-01-01',
        purchase_price: '1600.00',
        warranty_expiry_date: '2027-01-01',
        warranty_status: 'Valid',
        asset_status: 'Available',
        assigned_employee_id: null,
        assigned_employee: null,
        notes: '',
        created_at: '2025-01-01T00:00:00+05:30',
        updated_at: '2026-12-15T00:00:00+05:30',
      },
    });

    renderWithProviders(
      <EmployeeDrawer
        open
        onOpenChange={vi.fn()}
        employee={SAMPLE_EMPLOYEE}
        departments={['Engineering']}
      />,
    );

    expect(await screen.findByText('Engineering laptop')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /AST-001/i })).toHaveAttribute('href', '/assets/1');

    // Attempt Inactive -> 409 message with asset link
    await user.click(screen.getByRole('combobox', { name: /Employment Status/i }));
    await user.click(screen.getByRole('option', { name: 'Inactive' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      (await screen.findAllByText('Employee cannot be made inactive while holding assets: AST-001'))
        .length,
    ).toBeGreaterThan(0);

    // Unassign asset from drawer
    await user.click(screen.getByRole('button', { name: 'Unassign' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Unassign asset' }));
    await waitFor(() => expect(unassignSpy).toHaveBeenCalledWith(1, expect.any(Object)));
  });
});

describe('EmployeesPage role visibility and states', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hides create/edit controls for viewers and renders empty state when database has no employees', async () => {
    vi.spyOn(employeesApi, 'departments').mockResolvedValue({ data: [] });
    vi.spyOn(employeesApi, 'list').mockResolvedValue({
      data: [],
      meta: { page: 1, page_size: 25, total: 0, total_pages: 0 },
    });

    renderWithProviders(<EmployeesPage />, 'viewer');

    const emptyPrompts = await screen.findAllByText(
      'Add your first employee to start assigning assets.',
    );
    expect(emptyPrompts.length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Add employee' })).not.toBeInTheDocument();
  });
});
