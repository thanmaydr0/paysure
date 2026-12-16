import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assetsApi, authApi, employeesApi } from '@/api';
import { AuthContext, type AuthContextValue } from '@/auth/auth-context';
import { TooltipProvider, ToastProvider } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { todayISTString } from '@/lib/format';
import { AssetDetailPage } from '@/pages/AssetDetailPage';
import type { Asset, AssetDetail, UserRole } from '@/types/api';
import { assetFormSchema } from './asset-schema';
import { AssignAssetDialog } from './AssignAssetDialog';

function makeAuthValue(role: UserRole = 'admin'): AuthContextValue {
  return {
    user: { id: 1, email: 'admin@example.test', full_name: 'Demo Admin', role },
    isLoading: false,
    signIn: vi.fn(),
    signOut: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(undefined),
  };
}

function renderWithRouter(
  ui: React.ReactElement,
  initialEntry = '/assets/1',
  role: UserRole = 'admin',
) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ToastProvider>
          <AuthContext.Provider value={makeAuthValue(role)}>
            <MemoryRouter initialEntries={[initialEntry]}>
              <Routes>
                <Route path="/assets" element={<div>Assets List Route</div>} />
                <Route path="/assets/:id" element={ui} />
              </Routes>
            </MemoryRouter>
          </AuthContext.Provider>
        </ToastProvider>
      </TooltipProvider>
    </QueryClientProvider>,
  );
}

const SAMPLE_ASSET: Asset = {
  id: 1,
  asset_code: 'AST-001',
  asset_name: 'Engineering laptop',
  asset_category: 'Laptop',
  brand: 'Lenovo',
  model: 'ThinkPad T14',
  serial_number: 'T14-A1',
  purchase_date: '2025-01-15',
  purchase_price: '85000.00',
  warranty_expiry_date: '2027-01-15',
  warranty_status: 'Valid',
  asset_status: 'Available',
  assigned_employee_id: null,
  assigned_employee: null,
  notes: 'Initial note',
  created_at: '2025-01-15T10:00:00+05:30',
  updated_at: '2025-01-15T10:00:00+05:30',
};

describe('assetFormSchema validation', () => {
  it('mirrors backend validation rules for price, purchase date, and warranty date', () => {
    const today = todayISTString();
    const invalid = assetFormSchema.safeParse({
      asset_name: 'ThinkPad X1',
      asset_code: 'AST-099',
      asset_category: 'Laptop',
      brand: 'Lenovo',
      model: 'X1 Carbon',
      serial_number: 'SN-099',
      purchase_date: '2099-12-31',
      purchase_price: '0',
      warranty_expiry_date: '2024-01-01',
      notes: '',
    });

    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      const messages = invalid.error.issues.map((issue) => issue.message);
      expect(messages).toContain('Purchase date cannot be in the future');
      expect(messages).toContain('Purchase price must be greater than zero');
      expect(messages).toContain('Warranty expiry date cannot be earlier than the purchase date');
    }

    const valid = assetFormSchema.safeParse({
      asset_name: 'ThinkPad X1',
      asset_code: 'AST-099',
      asset_category: 'Laptop',
      brand: 'Lenovo',
      model: 'X1 Carbon',
      serial_number: 'SN-099',
      purchase_date: today,
      purchase_price: '125000.50',
      warranty_expiry_date: today,
      notes: 'Ready',
    });
    expect(valid.success).toBe(true);
  });
});

describe('AssignAssetDialog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches only Active employees with department metadata and shows server 409 inline', async () => {
    const user = userEvent.setup();
    const listSpy = vi.spyOn(employeesApi, 'list').mockResolvedValue({
      data: [
        {
          id: 2,
          employee_id: 'PA-1002',
          employee_name: 'Diya Shah',
          email: 'diya@example.test',
          department: 'Finance',
          employment_status: 'Active',
          created_at: '2025-01-01T00:00:00+05:30',
          updated_at: '2025-01-01T00:00:00+05:30',
          assigned_asset_count: 1,
        },
      ],
      meta: { page: 1, page_size: 100, total: 1, total_pages: 1 },
    });

    vi.spyOn(assetsApi, 'assign').mockRejectedValueOnce(
      new ApiError({
        status: 409,
        code: 'asset_unavailable',
        message: 'Asset is Under Maintenance and cannot be assigned',
        details: [],
      }),
    );

    renderWithRouter(
      <AssignAssetDialog asset={SAMPLE_ASSET} open onOpenChange={vi.fn()} />,
      '/assets/1',
    );

    await waitFor(() =>
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'Active' }),
        expect.any(AbortSignal),
      ),
    );

    await user.click(screen.getByRole('combobox', { name: /Active Employee/i }));
    expect(await screen.findByText('PA-1002 · Finance')).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: /Diya Shah/i }));
    await user.click(screen.getByRole('button', { name: 'Assign asset' }));

    expect(
      await screen.findByText('Asset is Under Maintenance and cannot be assigned'),
    ).toBeInTheDocument();
  });
});

describe('AssetDetailPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a clear 404 state with link back to IT Assets for unknown IDs', async () => {
    vi.spyOn(assetsApi, 'fetchQrBlobUrl').mockResolvedValue('blob:missing-asset-qr');
    vi.spyOn(assetsApi, 'get').mockRejectedValueOnce(
      new ApiError({
        status: 404,
        code: 'asset_not_found',
        message: 'Asset 9999 was not found',
        details: [],
      }),
    );
    vi.spyOn(assetsApi, 'meta').mockResolvedValueOnce({
      data: {
        categories: [
          'Laptop',
          'Desktop',
          'Mobile Phone',
          'Monitor',
          'Networking Equipment',
          'Accessories',
          'Other',
        ],
        statuses: ['Available', 'Assigned', 'Under Maintenance', 'Retired'],
      },
    });

    renderWithRouter(<AssetDetailPage />, '/assets/9999');

    expect(await screen.findByText('This asset could not be found.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to IT Assets' })).toBeInTheDocument();
  });

  it('confirms before changing status away from Assigned and shows Assigned disabled reason', async () => {
    const user = userEvent.setup();
    const assignedDetail: AssetDetail = {
      ...SAMPLE_ASSET,
      asset_status: 'Assigned',
      assigned_employee_id: 2,
      assigned_employee: {
        id: 2,
        employee_id: 'PA-1002',
        employee_name: 'Diya Shah',
      },
      history: [
        {
          id: 10,
          action: 'assigned',
          employee_id: 2,
          performed_by_user_id: 1,
          note: 'Issued to Finance',
          occurred_at: '2026-12-01T10:15:00+05:30',
        },
      ],
    };

    vi.spyOn(assetsApi, 'get').mockResolvedValue({ data: assignedDetail });
    vi.spyOn(assetsApi, 'fetchQrBlobUrl').mockResolvedValue('blob:asset-qr-preview');
    vi.spyOn(assetsApi, 'meta').mockResolvedValue({
      data: {
        categories: [
          'Laptop',
          'Desktop',
          'Mobile Phone',
          'Monitor',
          'Networking Equipment',
          'Accessories',
          'Other',
        ],
        statuses: ['Available', 'Assigned', 'Under Maintenance', 'Retired'],
      },
    });
    vi.spyOn(employeesApi, 'get').mockResolvedValue({
      data: {
        id: 2,
        employee_id: 'PA-1002',
        employee_name: 'Diya Shah',
        email: 'diya.shah@example.test',
        department: 'Finance',
        employment_status: 'Active',
        created_at: '2025-01-01T00:00:00+05:30',
        updated_at: '2025-01-01T00:00:00+05:30',
        assigned_asset_count: 1,
        assigned_assets: [],
        counts: { assigned_assets: 1 },
      },
    });
    vi.spyOn(employeesApi, 'list').mockResolvedValue({
      data: [],
      meta: { page: 1, page_size: 100, total: 0, total_pages: 0 },
    });
    vi.spyOn(authApi, 'listUsers').mockResolvedValue({
      data: [],
      meta: { page: 1, page_size: 100, total: 0, total_pages: 0 },
    });

    renderWithRouter(<AssetDetailPage />, '/assets/1');

    expect(await screen.findByText('diya.shah@example.test')).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Asset lifecycle status' }));
    expect(screen.getAllByText('Use Assign').length).toBeGreaterThan(0);
    expect(screen.getByRole('option', { name: /Assigned/i })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    await user.click(screen.getByRole('option', { name: 'Under Maintenance' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText(/will automatically unassign the asset/i)).toBeInTheDocument();
  });
});
