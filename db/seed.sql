-- DEMO RESET: this script truncates and replaces assignment employees, assets,
-- subscriptions, and their dependent history/log rows. Run only against the demo database.
-- Demo users are managed separately by backend/scripts/seed.py.
BEGIN;

TRUNCATE TABLE public.employees, public.assets, public.subscriptions
    RESTART IDENTITY CASCADE;

INSERT INTO public.employees (employee_id, employee_name, email, department, employment_status)
VALUES
    ('PA-1001', 'Aarav Menon', 'aarav.menon@example.test', 'Engineering', 'Active'),
    ('PA-1002', 'Diya Shah', 'diya.shah@example.test', 'Finance', 'Active'),
    ('PA-1003', 'Kabir Rao', 'kabir.rao@example.test', 'Operations', 'Active'),
    ('PA-1004', 'Meera Iyer', 'meera.iyer@example.test', 'Sales', 'Active'),
    ('PA-1005', 'Nikhil Das', 'nikhil.das@example.test', 'People', 'Active'),
    ('PA-1006', 'Tara Kulkarni', 'tara.kulkarni@example.test', 'Engineering', 'Active'),
    ('PA-1007', 'Ishaan Sen', 'ishaan.sen@example.test', 'Sales', 'Inactive'),
    ('PA-1008', 'Riya Kapoor', 'riya.kapoor@example.test', 'Operations', 'Inactive');

WITH today AS (
    SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS d
), asset_rows (
    asset_code, asset_name, asset_category, brand, model, serial_number,
    purchase_days_ago, warranty_days_from_today, purchase_price, asset_status,
    employee_code, notes
) AS (
    VALUES
        ('AST-001', 'Engineering laptop', 'Laptop', 'Lenovo', 'ThinkPad T14', 'T14-A1', 600, 4, 1600.00, 'Assigned', 'PA-1001', 'Issued for software development.'),
        ('AST-002', 'Engineering travel laptop', 'Laptop', 'Apple', 'MacBook Air', 'MBA-B2', 420, 12, 1400.00, 'Assigned', 'PA-1001', 'Second device held by the same employee for travel.'),
        ('AST-003', 'Finance desktop', 'Desktop', 'Dell', 'OptiPlex 7010', 'OPT-C3', 500, 27, 900.00, 'Assigned', 'PA-1002', 'Finance workstation.'),
        ('AST-004', 'Operations mobile', 'Mobile Phone', 'Samsung', 'Galaxy S24', 'S24-D4', 330, 180, 800.00, 'Assigned', 'PA-1003', 'Operations duty phone.'),
        ('AST-005', 'Sales monitor', 'Monitor', 'LG', '27UP850', 'LG-E5', 300, 240, 420.00, 'Assigned', 'PA-1004', 'External display for customer presentations.'),
        ('AST-006', 'People team laptop', 'Laptop', 'HP', 'EliteBook 840', 'HP-F6', 220, 365, 1250.00, 'Assigned', 'PA-1005', 'People operations workstation.'),
        ('AST-007', 'Retired field phone', 'Mobile Phone', 'Google', 'Pixel 6a', 'PIX-G7', 1200, -420, 300.00, 'Retired', NULL, 'Retired after the field program ended.'),
        ('AST-008', 'Spare monitor', 'Monitor', 'Acer', 'Vero B247Y', 'ACR-H8', 180, -12, 280.00, 'Available', NULL, 'Available spare monitor.'),
        ('AST-009', 'Office network switch', 'Networking Equipment', 'Ubiquiti', 'USW-24', 'USW-I9', 400, 160, 650.00, 'Under Maintenance', NULL, 'Port diagnostics in progress.'),
        ('AST-010', 'Lab desktop', 'Desktop', 'Dell', 'Precision 3460', 'DEL-J0', 260, 140, 1350.00, 'Under Maintenance', NULL, 'Awaiting a replacement power supply.'),
        ('AST-011', 'Available developer laptop', 'Laptop', 'Lenovo', 'ThinkPad E14', 'LEN-K1', 100, 500, 1100.00, 'Available', NULL, 'Prepared for the next engineering hire.'),
        ('AST-012', 'Conference room display', 'Other', 'ViewSonic', 'ViewBoard 50', 'VS-L2', 150, 540, 2100.00, 'Available', NULL, 'Shared presentation equipment.'),
        ('AST-013', 'USB-C docking station', 'Accessories', 'Anker', '777 Dock', 'ANK-M3', 60, 600, 240.00, 'Available', NULL, 'Unassigned docking station.'),
        ('AST-014', 'Wi-Fi access point', 'Networking Equipment', 'TP-Link', 'Omada EAP650', 'TPL-N4', 45, 650, 180.00, 'Available', NULL, 'Long-term inventory note: retained as a spare for the second-floor training suite; verify the mounting kit, firmware channel, and assigned network VLAN before deployment.')
)
INSERT INTO public.assets (
    asset_code, asset_name, asset_category, brand, model, serial_number,
    purchase_date, purchase_price, warranty_expiry_date, asset_status,
    assigned_employee_id, notes
)
SELECT
    a.asset_code, a.asset_name, a.asset_category, a.brand, a.model, a.serial_number,
    today.d - a.purchase_days_ago, a.purchase_price, today.d + a.warranty_days_from_today,
    a.asset_status, e.id, a.notes
FROM asset_rows AS a
CROSS JOIN today
LEFT JOIN public.employees AS e ON e.employee_id = a.employee_code;

INSERT INTO public.asset_assignment_history (asset_id, employee_id, action, note, occurred_at)
SELECT a.id, a.assigned_employee_id, 'assigned', 'Seeded active assignment', now() - interval '20 days'
FROM public.assets AS a
WHERE a.assigned_employee_id IS NOT NULL;

WITH today AS (
    SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date AS d
), subscription_rows (
    subscription_name, service_provider, subscription_category, subscription_cost,
    billing_cycle, total_licenses, used_licenses, subscription_status,
    renewal_days_from_today, auto_renewal, start_days_ago
) AS (
    VALUES
        ('Google Workspace', 'Google', 'Productivity Software', 10000.00, 'Monthly', 20, 18, 'Active', 3, TRUE, 450),
        ('GitHub', 'GitHub', 'Developer Tools', 24000.00, 'Yearly', 12, 6, 'Active', 9, TRUE, 500),
        ('Cloud Hosting', 'Example Cloud', 'Cloud Infrastructure', 30000.00, 'Quarterly', 15, 8, 'Active', 18, TRUE, 420),
        ('AI API', 'Example AI', 'Artificial Intelligence', 12000.00, 'Monthly', 10, 10, 'Active', 28, FALSE, 300),
        ('Customer CRM', 'Example CRM', 'Other', 60000.00, 'Half-Yearly', 20, 6, 'Active', -3, TRUE, 700),
        ('Endpoint Security', 'Example Security', 'Security', 36000.00, 'Yearly', 20, 0, 'Active', 75, TRUE, 600),
        ('Domain Portfolio', 'Example Domains', 'Domain and Hosting', 12000.00, 'Yearly', 10, 4, 'Active', 120, FALSE, 900),
        ('Team Messaging', 'Example Messages', 'Communication', 6000.00, 'Monthly', 10, 2, 'Active', 200, TRUE, 250),
        ('Project Planning', 'Example Projects', 'Productivity Software', 8000.00, 'Monthly', 5, 0, 'Cancelled', 12, FALSE, 400),
        ('Legacy Analytics', 'Example Analytics', 'Communication', 48000.00, 'Yearly', 8, 4, 'Expired', 90, FALSE, 1000)
)
INSERT INTO public.subscriptions (
    subscription_name, service_provider, subscription_category, subscription_cost,
    billing_cycle, subscription_start_date, next_renewal_date, total_licenses,
    used_licenses, subscription_status, auto_renewal, notes
)
SELECT
    s.subscription_name, s.service_provider, s.subscription_category, s.subscription_cost,
    s.billing_cycle, today.d - s.start_days_ago, today.d + s.renewal_days_from_today,
    s.total_licenses, s.used_licenses, s.subscription_status, s.auto_renewal,
    'Fictional demo subscription with illustrative INR pricing.'
FROM subscription_rows AS s
CROSS JOIN today;

-- Active subscriptions total INR 54,000 monthly-equivalent / INR 6,48,000 annual-equivalent.
-- The assignment example trio (Google Workspace, GitHub, Cloud Hosting) totals INR 22,000 / INR 2,64,000.
INSERT INTO public.subscription_renewal_history (
    subscription_id, previous_renewal_date, new_renewal_date,
    billing_cycle, cost_at_renewal, renewed_at
)
SELECT
    s.id,
    s.next_renewal_date - CASE s.billing_cycle
        WHEN 'Monthly' THEN interval '1 month'
        WHEN 'Quarterly' THEN interval '3 months'
        WHEN 'Half-Yearly' THEN interval '6 months'
        ELSE interval '1 year'
    END,
    s.next_renewal_date,
    s.billing_cycle,
    s.subscription_cost,
    now() - interval '30 days'
FROM public.subscriptions AS s;

WITH ist_month AS (
    SELECT date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date AS month_start
)
INSERT INTO public.budgets (month, amount)
SELECT month_start, 100000.00 FROM ist_month
UNION ALL
SELECT (month_start + interval '1 month')::date, 110000.00 FROM ist_month
ON CONFLICT (month) DO UPDATE SET amount = EXCLUDED.amount;

INSERT INTO public.app_settings (key, value)
VALUES
    ('default_monthly_budget', '100000.00'),
    ('reminder_enabled', 'false'),
    ('reminder_recipients', 'technology-ops@example.test'),
    ('reminder_lead_days', '30,14,7,1')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

COMMIT;
