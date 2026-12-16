BEGIN;

-- pg_trgm is kept in the Supabase extensions schema so application objects stay in public.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.employees (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    employee_id VARCHAR(32) NOT NULL,
    employee_name VARCHAR(120) NOT NULL,
    email VARCHAR(254) NOT NULL,
    department VARCHAR(80) NOT NULL,
    employment_status VARCHAR(16) NOT NULL DEFAULT 'Active'
        CHECK (employment_status IN ('Active', 'Inactive')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Replace the former case-sensitive unique constraint with case-insensitive uniqueness.
ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_employee_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_employee_id_lower ON public.employees (lower(employee_id));
CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_email_lower ON public.employees (lower(email));
CREATE INDEX IF NOT EXISTS ix_employees_department ON public.employees (department);
CREATE INDEX IF NOT EXISTS ix_employees_employment_status ON public.employees (employment_status);
CREATE INDEX IF NOT EXISTS ix_employees_name_trgm ON public.employees USING GIN (employee_name extensions.gin_trgm_ops);

CREATE TABLE IF NOT EXISTS public.assets (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asset_code VARCHAR(32) NOT NULL UNIQUE,
    asset_name VARCHAR(120) NOT NULL,
    asset_category VARCHAR(40) NOT NULL CHECK (asset_category IN (
        'Laptop', 'Desktop', 'Mobile Phone', 'Monitor', 'Networking Equipment', 'Accessories', 'Other'
    )),
    brand VARCHAR(80) NOT NULL,
    model VARCHAR(100) NOT NULL,
    serial_number VARCHAR(100) NOT NULL DEFAULT '',
    purchase_date DATE NOT NULL,
    purchase_price NUMERIC(12,2) NOT NULL CHECK (purchase_price > 0),
    warranty_expiry_date DATE NOT NULL,
    asset_status VARCHAR(24) NOT NULL DEFAULT 'Available' CHECK (asset_status IN (
        'Available', 'Assigned', 'Under Maintenance', 'Retired'
    )),
    assigned_employee_id BIGINT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_assets_warranty_after_purchase CHECK (warranty_expiry_date >= purchase_date),
    CONSTRAINT ck_assets_serial_number_nonempty CHECK (btrim(serial_number) <> ''),
    CONSTRAINT ck_assets_assignment_status CHECK (
        (asset_status = 'Assigned') = (assigned_employee_id IS NOT NULL)
    )
);
DO $$
BEGIN
    ALTER TABLE public.assets ADD CONSTRAINT ck_assets_serial_number_nonempty
        CHECK (btrim(serial_number) <> '') NOT VALID;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END
$$;
CREATE INDEX IF NOT EXISTS ix_assets_asset_category ON public.assets (asset_category);
CREATE INDEX IF NOT EXISTS ix_assets_asset_status ON public.assets (asset_status);
CREATE INDEX IF NOT EXISTS ix_assets_assigned_employee_id ON public.assets (assigned_employee_id);
CREATE INDEX IF NOT EXISTS ix_assets_purchase_date ON public.assets (purchase_date);
CREATE INDEX IF NOT EXISTS ix_assets_purchase_price ON public.assets (purchase_price);
CREATE INDEX IF NOT EXISTS ix_assets_warranty_expiry_date ON public.assets (warranty_expiry_date);
CREATE INDEX IF NOT EXISTS ix_assets_serial_number ON public.assets (serial_number);
CREATE INDEX IF NOT EXISTS ix_assets_name_trgm ON public.assets USING GIN (asset_name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_assets_code_trgm ON public.assets USING GIN (asset_code extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS ix_assets_serial_trgm ON public.assets USING GIN (serial_number extensions.gin_trgm_ops);

CREATE TABLE IF NOT EXISTS public.subscriptions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subscription_name VARCHAR(120) NOT NULL,
    service_provider VARCHAR(120) NOT NULL,
    subscription_category VARCHAR(40) NOT NULL CHECK (subscription_category IN (
        'Productivity Software', 'Cloud Infrastructure', 'Artificial Intelligence',
        'Developer Tools', 'Security', 'Domain and Hosting', 'Communication', 'Other'
    )),
    subscription_cost NUMERIC(12,2) NOT NULL CHECK (subscription_cost > 0),
    billing_cycle VARCHAR(16) NOT NULL CHECK (billing_cycle IN (
        'Monthly', 'Quarterly', 'Half-Yearly', 'Yearly'
    )),
    subscription_start_date DATE NOT NULL,
    next_renewal_date DATE NOT NULL,
    total_licenses INTEGER NOT NULL CHECK (total_licenses > 0),
    used_licenses INTEGER NOT NULL CHECK (used_licenses >= 0),
    subscription_status VARCHAR(16) NOT NULL DEFAULT 'Active'
        CHECK (subscription_status IN ('Active', 'Expired', 'Cancelled')),
    auto_renewal BOOLEAN NOT NULL DEFAULT FALSE,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_subscriptions_licenses_used_lte_total CHECK (used_licenses <= total_licenses),
    CONSTRAINT ck_subscriptions_renewal_after_start CHECK (next_renewal_date >= subscription_start_date)
);
CREATE INDEX IF NOT EXISTS ix_subscriptions_status ON public.subscriptions (subscription_status);
CREATE INDEX IF NOT EXISTS ix_subscriptions_billing_cycle ON public.subscriptions (billing_cycle);
CREATE INDEX IF NOT EXISTS ix_subscriptions_category ON public.subscriptions (subscription_category);
CREATE INDEX IF NOT EXISTS ix_subscriptions_next_renewal_date ON public.subscriptions (next_renewal_date);
CREATE INDEX IF NOT EXISTS ix_subscriptions_name_trgm ON public.subscriptions USING GIN (subscription_name extensions.gin_trgm_ops);

CREATE TABLE IF NOT EXISTS public.users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    full_name VARCHAR(120) NOT NULL DEFAULT '',
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'manager', 'viewer')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS public.asset_assignment_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asset_id BIGINT NOT NULL REFERENCES public.assets(id) ON DELETE CASCADE,
    employee_id BIGINT NULL REFERENCES public.employees(id) ON DELETE SET NULL,
    action VARCHAR(16) NOT NULL CHECK (action IN ('assigned', 'unassigned')),
    performed_by_user_id BIGINT NULL REFERENCES public.users(id) ON DELETE SET NULL,
    note TEXT NOT NULL DEFAULT '',
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_asset_assignment_history_asset_time
    ON public.asset_assignment_history (asset_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS ix_asset_assignment_history_employee_id
    ON public.asset_assignment_history (employee_id);
CREATE INDEX IF NOT EXISTS ix_asset_assignment_history_performer_id
    ON public.asset_assignment_history (performed_by_user_id);
CREATE INDEX IF NOT EXISTS ix_asset_assignment_history_occurred_at
    ON public.asset_assignment_history (occurred_at);

CREATE TABLE IF NOT EXISTS public.subscription_renewal_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subscription_id BIGINT NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
    previous_renewal_date DATE NOT NULL,
    new_renewal_date DATE NOT NULL,
    billing_cycle VARCHAR(16) NOT NULL CHECK (billing_cycle IN (
        'Monthly', 'Quarterly', 'Half-Yearly', 'Yearly'
    )),
    cost_at_renewal NUMERIC(12,2) NOT NULL CHECK (cost_at_renewal > 0),
    performed_by_user_id BIGINT NULL REFERENCES public.users(id) ON DELETE SET NULL,
    idempotency_key VARCHAR(255) NULL,
    renewed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.subscription_renewal_history
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(255) NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_renewal_history_idempotency_key
    ON public.subscription_renewal_history (idempotency_key);
CREATE INDEX IF NOT EXISTS ix_subscription_renewal_history_subscription_time
    ON public.subscription_renewal_history (subscription_id, renewed_at DESC);
CREATE INDEX IF NOT EXISTS ix_subscription_renewal_history_performer_id
    ON public.subscription_renewal_history (performed_by_user_id);
CREATE INDEX IF NOT EXISTS ix_subscription_renewal_history_renewed_at
    ON public.subscription_renewal_history (renewed_at);

CREATE TABLE IF NOT EXISTS public.budgets (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    month DATE NOT NULL UNIQUE CHECK (EXTRACT(DAY FROM month) = 1),
    amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_budgets_month ON public.budgets (month);

CREATE TABLE IF NOT EXISTS public.reminder_log (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    subscription_id BIGINT NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
    renewal_date DATE NOT NULL,
    days_before INTEGER NOT NULL CHECK (days_before > 0),
    recipient TEXT NOT NULL,
    status VARCHAR(8) NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
    error TEXT NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_reminder_log_delivery UNIQUE (subscription_id, renewal_date, days_before, recipient)
);
CREATE INDEX IF NOT EXISTS ix_reminder_log_subscription_id ON public.reminder_log (subscription_id);
CREATE INDEX IF NOT EXISTS ix_reminder_log_renewal_date ON public.reminder_log (renewal_date);
CREATE INDEX IF NOT EXISTS ix_reminder_log_sent_at ON public.reminder_log (sent_at);

CREATE TABLE IF NOT EXISTS public.app_settings (
    key VARCHAR(100) PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_employees_set_updated_at ON public.employees;
CREATE TRIGGER trg_employees_set_updated_at BEFORE UPDATE ON public.employees
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_assets_set_updated_at ON public.assets;
CREATE TRIGGER trg_assets_set_updated_at BEFORE UPDATE ON public.assets
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_subscriptions_set_updated_at ON public.subscriptions;
CREATE TRIGGER trg_subscriptions_set_updated_at BEFORE UPDATE ON public.subscriptions
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_users_set_updated_at ON public.users;
CREATE TRIGGER trg_users_set_updated_at BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_budgets_set_updated_at ON public.budgets;
CREATE TRIGGER trg_budgets_set_updated_at BEFORE UPDATE ON public.budgets
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_app_settings_set_updated_at ON public.app_settings;
CREATE TRIGGER trg_app_settings_set_updated_at BEFORE UPDATE ON public.app_settings
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

COMMENT ON TABLE public.assets IS 'Company technology inventory. Assigned status must match a non-null assigned employee.';
COMMENT ON COLUMN public.assets.purchase_price IS 'Purchase price in INR, stored to two decimal places.';
COMMENT ON COLUMN public.assets.assigned_employee_id IS 'Current employee custodian; RESTRICT prevents deleting a referenced employee.';
COMMENT ON TABLE public.subscriptions IS 'Recurring technology services; costs are stored in INR.';
COMMENT ON COLUMN public.subscriptions.used_licenses IS 'Must be between zero and total_licenses, inclusive.';
COMMENT ON TABLE public.asset_assignment_history IS 'Audit log of asset assignment and unassignment events.';
COMMENT ON TABLE public.subscription_renewal_history IS 'Audit log of subscription renewal dates and renewal-time prices.';
COMMENT ON TABLE public.budgets IS 'Monthly technology budgets keyed by the first day of the month.';
COMMENT ON TABLE public.reminder_log IS 'Idempotent delivery log for subscription renewal reminders.';
COMMENT ON TABLE public.app_settings IS 'Application defaults, including the fallback monthly budget and reminder settings.';

-- BEGIN SUPABASE DATA API GUARD
-- The FastAPI service connects as the database owner through the Supabase pooler and
-- enforces application roles itself. Keep RLS enabled with no policies on these tables:
-- owner/BYPASSRLS connections used by the service still work, while anon/authenticated
-- Data API roles cannot read or write rows. Do not add public Data API policies here.
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_assignment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_renewal_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
-- END SUPABASE DATA API GUARD

COMMIT;
