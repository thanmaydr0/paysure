import { useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  Button,
  Combobox,
  ConfirmDialog,
  CurrencyInput,
  DataTable,
  EmptyState,
  FilterBar,
  FormField,
  Input,
  ToastProvider,
  TooltipProvider,
  useToast,
  type DataTableColumn,
} from './index';

describe('Button and FormField', () => {
  it('disables button during loading while keeping text in DOM', () => {
    render(
      <Button variant="primary" loading>
        Save asset
      </Button>,
    );
    const btn = screen.getByRole('button', { name: /save asset/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
  });

  it('wires FormField hint and error via aria-describedby and aria-invalid', () => {
    render(
      <FormField label="Serial number" required error="Serial number cannot be empty.">
        <Input defaultValue="" />
      </FormField>,
    );
    const input = screen.getByLabelText(/serial number/i);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedById = input.getAttribute('aria-describedby');
    expect(describedById).toBeTruthy();
    expect(screen.getByRole('alert')).toHaveTextContent('Serial number cannot be empty.');
  });
});

describe('CurrencyInput', () => {
  it('applies en-IN grouping while typing and emits a clean decimal string', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    function Wrapper() {
      const [val, setVal] = useState('');
      return (
        <CurrencyInput
          aria-label="Purchase price"
          value={val}
          onValueChange={(next) => {
            setVal(next);
            onValueChange(next);
          }}
        />
      );
    }

    render(<Wrapper />);
    const input = screen.getByLabelText('Purchase price');
    await user.type(input, '120000');

    expect(input).toHaveValue('1,20,000');
    expect(onValueChange).toHaveBeenLastCalledWith('120000');
  });
});

describe('Combobox', () => {
  it('filters options and selects a matching employee', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(
      <Combobox
        aria-label="Custodian"
        value=""
        onValueChange={onValueChange}
        options={[
          { value: '1', label: 'Priya Nair', secondaryText: 'PA-1012' },
          { value: '2', label: 'Aarav Menon', secondaryText: 'PA-1001' },
        ]}
      />,
    );

    await user.click(screen.getByRole('combobox', { name: 'Custodian' }));
    const search = screen.getByPlaceholderText('Search by name or ID');
    await user.type(search, 'Priya');
    await user.click(screen.getByRole('option', { name: /Priya Nair/i }));

    expect(onValueChange).toHaveBeenCalledWith('1');
  });
});

describe('DataTable and FilterBar', () => {
  interface Row {
    id: number;
    code: string;
    name: string;
  }

  const columns: DataTableColumn<Row>[] = [
    { key: 'code', header: 'Code', sortable: true, render: (r) => r.code },
    { key: 'name', header: 'Name', sortable: true, render: (r) => r.name },
  ];

  it('renders sortable headers with aria-sort, empty state, and pagination counts', async () => {
    const user = userEvent.setup();
    const onSortChange = vi.fn();
    const onPageChange = vi.fn();

    const { rerender } = render(
      <DataTable
        columns={columns}
        rows={[
          { id: 1, code: 'AST-001', name: 'Laptop' },
          { id: 2, code: 'AST-002', name: 'Monitor' },
        ]}
        getRowKey={(r) => r.id}
        sort="code"
        order="asc"
        onSortChange={onSortChange}
        meta={{ page: 1, page_size: 2, total: 5, total_pages: 3 }}
        onPageChange={onPageChange}
      />,
    );

    const codeHeader = screen.getByRole('columnheader', { name: 'Code' });
    expect(codeHeader).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByText(/Showing/i)).toHaveTextContent('Showing 1–2 of 5');

    await user.click(screen.getByRole('button', { name: 'Code' }));
    expect(onSortChange).toHaveBeenCalledWith('code', 'desc');

    rerender(
      <DataTable
        columns={columns}
        rows={[]}
        getRowKey={(r) => r.id}
        emptyState={
          <EmptyState
            title="No assets match these filters."
            description="Clear filters to see all assets."
          />
        }
      />,
    );
    expect(screen.getAllByText('No assets match these filters.').length).toBeGreaterThan(0);
  });

  it('shows Clear filters only when active and debounces search input', async () => {
    const user = userEvent.setup();
    const onSearchChange = vi.fn();
    const onClearFilters = vi.fn();

    const { rerender } = render(
      <FilterBar
        searchValue=""
        onSearchChange={onSearchChange}
        hasActiveFilters={false}
        onClearFilters={onClearFilters}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText('Search records');
    await user.type(searchInput, 'AST');

    await waitFor(
      () => {
        expect(onSearchChange).toHaveBeenCalledWith('AST');
      },
      { timeout: 1000 },
    );

    rerender(
      <FilterBar
        searchValue="AST"
        onSearchChange={onSearchChange}
        hasActiveFilters={true}
        onClearFilters={onClearFilters}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });
});

describe('ToastProvider and ConfirmDialog', () => {
  it('announces toast notifications with role="status" and handles confirm dialog', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    function Demo() {
      const toast = useToast();
      const [open, setOpen] = useState(false);
      return (
        <div>
          <Button onClick={() => toast.success('Asset AST-0042 assigned to Priya Nair.')}>
            Notify
          </Button>
          <Button variant="danger" onClick={() => setOpen(true)}>
            Open confirm
          </Button>
          <ConfirmDialog
            open={open}
            onOpenChange={setOpen}
            title="Retire asset"
            description="Confirm asset retirement."
            tone="danger"
            confirmLabel="Retire"
            onConfirm={onConfirm}
          />
        </div>
      );
    }

    render(
      <TooltipProvider>
        <ToastProvider>
          <Demo />
        </ToastProvider>
      </TooltipProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Notify' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Asset AST-0042 assigned to Priya Nair.',
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Open confirm' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retire' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
