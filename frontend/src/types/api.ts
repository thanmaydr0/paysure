import type { components } from './generated-api';

type ApiValues<T> = { [Key in keyof T]: NonNullable<T[Key]> };
type ApiCreate<T, Optional extends keyof T> = Omit<ApiValues<T>, Optional> &
  Partial<Pick<ApiValues<T>, Optional>>;

export type UserRole = components['schemas']['UserRole'];

export type EmploymentStatus = components['schemas']['EmployeeStatus'];

export type AssetCategory = components['schemas']['AssetCategory'];

export type AssetStatus = components['schemas']['AssetStatus'];

export type WarrantyStatus = 'Expired' | 'Expiring soon' | 'Valid';

export type SubscriptionCategory = components['schemas']['SubscriptionCategory'];

export type BillingCycle = components['schemas']['BillingCycle'];

export type SubscriptionStatus = components['schemas']['SubscriptionStatus'];

export type RenewalState = 'Overdue' | 'Due soon' | 'Upcoming' | 'Not applicable';

export type SortOrder = 'asc' | 'desc';

export interface PaginationMeta {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
}

export interface AdminUser extends AuthUser {
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
}

export type LoginRequest = ApiValues<components['schemas']['LoginRequest']>;

export interface LoginResult {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: AuthUser;
}

export type ChangePasswordRequest = ApiValues<components['schemas']['ChangePasswordRequest']>;

export type UserCreateRequest = ApiCreate<
  components['schemas']['UserCreateRequest'],
  'full_name' | 'role'
>;

export type UserPatchRequest = Partial<ApiValues<components['schemas']['UserPatchRequest']>>;

export interface UserListParams {
  page?: number;
  page_size?: number;
  q?: string;
  sort?: 'id' | 'email' | 'full_name' | 'role' | 'is_active' | 'created_at';
  order?: SortOrder;
}

export interface Employee {
  id: number;
  employee_id: string;
  employee_name: string;
  email: string;
  department: string;
  employment_status: EmploymentStatus;
  created_at: string;
  updated_at: string;
  assigned_asset_count: number;
}

export interface EmployeeAssignedAsset {
  id: number;
  asset_code: string;
  asset_name: string;
  asset_category: AssetCategory;
  assigned_since: string | null;
}

export interface EmployeeDetail extends Employee {
  assigned_assets: EmployeeAssignedAsset[];
  counts: {
    assigned_assets: number;
  };
}

export type EmployeeCreateRequest = ApiCreate<
  components['schemas']['EmployeeCreate'],
  'employment_status'
>;

export type EmployeeUpdateRequest = Partial<ApiValues<components['schemas']['EmployeeUpdate']>>;

export interface EmployeeListParams {
  page?: number;
  page_size?: number;
  q?: string;
  department?: string;
  status?: EmploymentStatus;
  sort?: 'employee_name' | 'employee_id' | 'department' | 'created_at';
  order?: SortOrder;
}

export interface AssignedEmployeeSummary {
  id: number;
  employee_id: string;
  employee_name: string;
}

export interface AssetHistory {
  id: number;
  action: 'assigned' | 'unassigned';
  employee_id: number | null;
  performed_by_user_id: number | null;
  note: string;
  occurred_at: string;
}

export interface Asset {
  id: number;
  asset_code: string;
  asset_name: string;
  asset_category: AssetCategory;
  brand: string;
  model: string;
  serial_number: string;
  purchase_date: string;
  purchase_price: string;
  warranty_expiry_date: string;
  warranty_status: WarrantyStatus;
  asset_status: AssetStatus;
  assigned_employee_id: number | null;
  assigned_employee: AssignedEmployeeSummary | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface AssetDetail extends Asset {
  history: AssetHistory[];
}

export interface AssetMeta {
  categories: AssetCategory[];
  statuses: AssetStatus[];
}

export type AssetCreateRequest = Omit<
  ApiCreate<components['schemas']['AssetCreate'], 'notes'>,
  'purchase_price'
> & { purchase_price: string };

export type AssetUpdateRequest = Omit<
  Partial<ApiValues<components['schemas']['AssetUpdate']>>,
  'purchase_price' | 'asset_status'
> & {
  purchase_price?: string;
  asset_status?: Exclude<AssetStatus, 'Assigned'>;
};

export type AssetAssignRequest = ApiCreate<components['schemas']['AssignmentRequest'], 'note'>;

export type AssetUnassignRequest = ApiCreate<components['schemas']['AssetActionNote'], 'note'>;

export interface AssetListParams {
  page?: number;
  page_size?: number;
  q?: string;
  category?: AssetCategory;
  status?: AssetStatus;
  assigned_employee_id?: string;
  warranty_expiring_within_days?: number;
  sort?:
    | 'purchase_price'
    | 'purchase_date'
    | 'asset_name'
    | 'asset_code'
    | 'warranty_expiry_date'
    | 'created_at';
  order?: SortOrder;
}

export interface SubscriptionRenewalHistory {
  id: number;
  previous_renewal_date: string;
  next_renewal_date: string;
  billing_cycle: BillingCycle;
  cost_at_renewal: string;
  performed_by_user_id: number | null;
  renewed_at: string;
}

export interface Subscription {
  id: number;
  subscription_name: string;
  service_provider: string;
  subscription_category: SubscriptionCategory;
  subscription_cost: string;
  monthly_equivalent_cost: string;
  annual_equivalent_cost: string;
  excluded_from_totals: boolean;
  billing_cycle: BillingCycle;
  subscription_start_date: string;
  next_renewal_date: string;
  total_licenses: number;
  used_licenses: number;
  unused_licenses: number;
  license_utilization_percent: number;
  low_utilization: boolean;
  estimated_unused_license_monthly_cost: string;
  days_until_renewal: number;
  renewal_state: RenewalState;
  subscription_status: SubscriptionStatus;
  auto_renewal: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface SubscriptionDetail extends Subscription {
  renewal_history: SubscriptionRenewalHistory[];
}

export interface SubscriptionRenewalResult {
  subscription: Subscription;
  history: SubscriptionRenewalHistory;
}

export interface SubscriptionMeta {
  categories: SubscriptionCategory[];
  cycles: BillingCycle[];
  statuses: SubscriptionStatus[];
  providers: string[];
}

export interface SubscriptionTotals {
  active_count: number;
  monthly_total: string;
  annual_total: string;
}

export type SubscriptionCreateRequest = Omit<
  ApiCreate<
    components['schemas']['SubscriptionCreate'],
    'subscription_status' | 'auto_renewal' | 'notes'
  >,
  'subscription_cost'
> & { subscription_cost: string };

export type SubscriptionUpdateRequest = Omit<
  Partial<ApiValues<components['schemas']['SubscriptionUpdate']>>,
  'subscription_cost'
> & { subscription_cost?: string };

export interface SubscriptionListParams {
  page?: number;
  page_size?: number;
  q?: string;
  category?: SubscriptionCategory;
  status?: SubscriptionStatus;
  billing_cycle?: BillingCycle;
  provider?: string;
  low_utilization?: boolean;
  renewing_within_days?: number;
  auto_renewal?: boolean;
  sort?:
    | 'subscription_name'
    | 'service_provider'
    | 'subscription_cost'
    | 'monthly_equivalent'
    | 'next_renewal_date'
    | 'utilization'
    | 'created_at';
  order?: SortOrder;
}

export interface DashboardSummary {
  total_assets: number;
  assigned_assets: number;
  available_assets: number;
  assets_under_maintenance: number;
  retired_assets: number;
  total_asset_purchase_value: string;
  purchase_value_excluding_retired: string;
  active_subscriptions: number;
  monthly_subscription_expense: string;
  annual_subscription_expense: string;
  subscriptions_renewing_within_30_days: number;
  overdue_subscription_renewals: number;
  assets_warranty_expiring_within_30_days: number;
  total_unused_licenses: number;
  monthly_unused_license_cost: string;
  low_utilization_subscriptions: number;
  generated_at: string;
  as_of_date: string;
  budget_month_amount: string | null;
  budget_remaining: string | null;
  budget_used_percent: number | null;
}

export interface CategoryExpensePoint {
  category: string;
  monthly_cost: string;
  annual_cost: string;
  subscription_count: number;
}

export interface ProviderExpensePoint {
  provider: string;
  monthly_cost: string;
  annual_cost: string;
  subscription_count: number;
}

export interface LicenseUtilizationPoint {
  subscription_id: number;
  name: string;
  provider: string;
  total: number;
  used: number;
  unused: number;
  utilization_percent: number;
  low: boolean;
}

export interface AssetDistributionPoint {
  label: string;
  count: number;
  purchase_value: string;
}

export interface MonthlyBudgetPoint {
  month: string;
  amount: string;
  budget: string;
}

export interface DashboardExpenses {
  by_category: CategoryExpensePoint[];
  by_provider: ProviderExpensePoint[];
  license_utilization: LicenseUtilizationPoint[];
  assets_by_category: AssetDistributionPoint[];
  assets_by_status: AssetDistributionPoint[];
  monthly_vs_budget: MonthlyBudgetPoint[];
}

export interface UpcomingRenewalItem {
  id: number;
  name: string;
  provider: string;
  cost: string;
  billing_cycle: BillingCycle;
  monthly_equivalent: string;
  next_renewal_date: string;
  days_until: number;
  auto_renewal: boolean;
}

export interface UpcomingRenewalsResponse {
  overdue: UpcomingRenewalItem[];
  upcoming: UpcomingRenewalItem[];
  window_end: string;
}

export interface WarrantyExpiryItem extends Asset {
  days_until: number;
}

export interface WarrantyExpiriesResponse {
  overdue: WarrantyExpiryItem[];
  upcoming: WarrantyExpiryItem[];
  window_end: string;
}

export interface RecommendationItem {
  type: string;
  subscription_id: number;
  subscription_name: string;
  message: string;
  estimated_monthly_unused_cost: string;
}

export interface CostRecommendationItem {
  id: string;
  type: string;
  severity: 'high' | 'warning' | 'medium' | 'informational';
  title: string;
  explanation: string;
  subscription_ids: number[];
  asset_ids: number[];
  estimated_monthly_saving: string | null;
  action_hint: string;
}

export interface CostRecommendationResult {
  items: CostRecommendationItem[];
  summary: {
    estimated_monthly_saving: string;
    estimated_annual_saving: string;
    subscriptions_with_savings: number;
    caption: string;
  };
}

export interface CostRecommendationEnvelope {
  data: CostRecommendationResult;
  meta: { caption: string };
}

export interface AssignmentHistoryRow {
  id: number;
  asset_id: number;
  asset_code: string;
  asset_name: string;
  employee_id: number | null;
  employee_name: string | null;
  action: 'assigned' | 'unassigned';
  performed_by_user_id: number | null;
  performed_by_email: string | null;
  note: string;
  occurred_at: string;
}

export interface RenewalHistoryRow {
  id: number;
  subscription_id: number;
  subscription_name: string;
  service_provider: string;
  previous_renewal_date: string;
  next_renewal_date: string;
  billing_cycle: BillingCycle;
  cost_at_renewal: string;
  performed_by_user_id: number | null;
  renewed_at: string;
}

export interface MonthlyBudgetRecord {
  month: string;
  amount: string;
  source: 'explicit' | 'default';
}

export interface DefaultBudgetRecord {
  amount: string;
  source: 'setting' | 'environment';
}

export interface BudgetComparisonItem {
  month: string;
  budget: string;
  committed_monthly_equivalent: string;
  variance: string;
  used_percent: number;
  source: 'explicit' | 'default';
  state: 'Within budget' | 'Near limit' | 'Over budget';
}

export interface BudgetComparisonResult {
  months: BudgetComparisonItem[];
  caption: string;
}

export type ReminderSettings = ApiValues<components['schemas']['ReminderSettings']>;

export type ReminderSettingsUpdate = ReminderSettings;

export interface ReminderRunResult {
  status: 'sent' | 'failed' | 'disabled' | 'locked' | 'no_due_subscriptions';
  recipients: number;
  sent: number;
  failed: number;
  skipped: number;
}

export interface ReminderLogItem {
  id: number;
  subscription_id: number;
  subscription_name: string;
  recipient: string;
  renewal_date: string;
  days_before: number;
  status: 'sent' | 'failed' | 'skipped';
  error: string | null;
  sent_at: string;
}

export interface BudgetResponse {
  monthly_amount: string;
}

export type BudgetUpdateRequest = Omit<
  ApiValues<components['schemas']['BudgetUpdate']>,
  'monthly_amount'
> & { monthly_amount: string };

export interface SendRemindersResult {
  sent: number;
}

export interface HealthStatus {
  status: string;
}
