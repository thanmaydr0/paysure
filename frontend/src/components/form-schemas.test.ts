import { describe, expect, it } from 'vitest';
import { assetFormSchema, normalizeMoneyDecimal } from './assets/asset-schema';
import { employeeFormSchema } from './employees/employee-schema';
import { subscriptionFormSchema } from './subscriptions/subscription-schema';
import { todayISTString } from '@/lib/format';

const validEmployee = {
  employee_name: 'Asha Rao',
  employee_id: 'EMP-01',
  email: 'asha@example.test',
  department: 'Engineering',
  employment_status: 'Active',
};

const validAsset = {
  asset_name: 'Studio display',
  asset_code: 'AST-01',
  asset_category: 'Monitor',
  brand: 'Example',
  model: 'Display 1',
  serial_number: 'SERIAL-01',
  purchase_date: '2026-01-01',
  purchase_price: '100.00',
  warranty_expiry_date: '2027-01-01',
  notes: '',
};

const validSubscription = {
  subscription_name: 'Workspace',
  service_provider: 'Example',
  subscription_category: 'Productivity Software',
  subscription_cost: '120.00',
  billing_cycle: 'Monthly',
  subscription_start_date: '2026-01-01',
  next_renewal_date: '2026-02-01',
  total_licenses: 10,
  used_licenses: 5,
  subscription_status: 'Active',
  auto_renewal: false,
  notes: '',
};

describe('employee form schema', () => {
  it('accepts valid records and normalizes ID, email, and department', () => {
    const parsed = employeeFormSchema.parse({
      ...validEmployee,
      employee_id: ' EMP-01 ',
      email: ' asha@example.test ',
      department: ' Engineering ',
    });

    expect(parsed).toMatchObject({
      employee_id: 'EMP-01',
      email: 'asha@example.test',
      department: 'Engineering',
    });
  });

  it.each([
    ['employee name edge whitespace', { employee_name: ' Asha' }],
    ['employee name too short', { employee_name: 'A' }],
    ['employee name too long', { employee_name: 'A'.repeat(121) }],
    ['employee ID characters', { employee_id: 'EMP 01' }],
    ['employee ID length', { employee_id: 'A' }],
    ['email format', { email: 'invalid-address' }],
    ['department required', { department: '  ' }],
    ['department length', { department: 'D'.repeat(81) }],
    ['employment status', { employment_status: 'On leave' }],
  ])('rejects %s', (_label, changed) => {
    expect(employeeFormSchema.safeParse({ ...validEmployee, ...changed }).success).toBe(false);
  });
});

describe('asset form schema', () => {
  it('accepts a valid asset and trims bounded text fields', () => {
    const parsed = assetFormSchema.parse({
      ...validAsset,
      asset_name: ' Studio display ',
      purchase_price: ' 100.00 ',
    });

    expect(parsed.asset_name).toBe('Studio display');
    expect(parsed.purchase_price).toBe('100.00');
  });

  it.each([
    ['asset name required', { asset_name: '  ' }],
    ['asset ID required', { asset_code: '' }],
    ['category supported', { asset_category: 'Furniture' }],
    ['brand required', { brand: '  ' }],
    ['model required', { model: '' }],
    ['serial required', { serial_number: '  ' }],
    ['purchase date format', { purchase_date: '01-01-2026' }],
    ['future purchase date', { purchase_date: '2999-12-31' }],
    ['positive money', { purchase_price: '0.00' }],
    ['money precision', { purchase_price: '1.001' }],
    ['warranty format', { warranty_expiry_date: 'tomorrow' }],
    ['warranty after purchase', { warranty_expiry_date: '2025-12-31' }],
  ])('rejects %s', (_label, changed) => {
    const value = { ...validAsset, ...changed };
    if (_label === 'future purchase date') {
      value.purchase_date = `${Number(todayISTString().slice(0, 4)) + 1}-01-01`;
    }
    expect(assetFormSchema.safeParse(value).success).toBe(false);
  });

  it('normalizes a money value to two decimal places', () => {
    expect(normalizeMoneyDecimal(' 12.5 ')).toBe('12.50');
    expect(normalizeMoneyDecimal('12.567')).toBe('12.56');
  });
});

describe('subscription form schema', () => {
  it('accepts valid records and trims bounded text and money fields', () => {
    const parsed = subscriptionFormSchema.parse({
      ...validSubscription,
      subscription_name: ' Workspace ',
      subscription_cost: ' 120.5 ',
    });

    expect(parsed.subscription_name).toBe('Workspace');
    expect(parsed.subscription_cost).toBe('120.5');
  });

  it.each([
    ['subscription name required', { subscription_name: '' }],
    ['service provider required', { service_provider: ' ' }],
    ['category supported', { subscription_category: 'Storage' }],
    ['positive cost', { subscription_cost: '0' }],
    ['cost precision', { subscription_cost: '1.234' }],
    ['billing cycle supported', { billing_cycle: 'Weekly' }],
    ['start date format', { subscription_start_date: 'Jan 1' }],
    ['renewal date format', { next_renewal_date: 'Jan 2' }],
    ['total licenses positive', { total_licenses: 0 }],
    ['total licenses integer', { total_licenses: 1.2 }],
    ['used licenses nonnegative', { used_licenses: -1 }],
    ['used licenses integer', { used_licenses: 2.5 }],
    ['used licenses do not exceed total', { used_licenses: 11 }],
    ['renewal after start', { next_renewal_date: '2025-12-31' }],
    ['status supported', { subscription_status: 'Paused' }],
    ['auto renewal boolean', { auto_renewal: 'yes' }],
  ])('rejects %s', (_label, changed) => {
    expect(subscriptionFormSchema.safeParse({ ...validSubscription, ...changed }).success).toBe(
      false,
    );
  });
});
