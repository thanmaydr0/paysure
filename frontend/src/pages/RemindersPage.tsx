import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth, useCan } from '@/auth/auth-context';
import { remindersApi } from '@/api';
import {
  Button,
  DataTable,
  Input,
  PageHeader,
  Panel,
  Switch,
  useToast,
  type DataTableColumn,
} from '@/components/ui';
import { formatDate, formatDateTime } from '@/lib/format';
import type { ReminderLogItem, ReminderSettings } from '@/types/api';

const LEAD_DAY_OPTIONS = [1, 3, 7, 14, 30];

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function RemindersPage() {
  const isAdmin = useCan('admin');
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [settingsDraft, setSettingsDraft] = useState<ReminderSettings | null>(null);
  const [emailDraft, setEmailDraft] = useState('');
  const [emailError, setEmailError] = useState('');
  const [leadDraft, setLeadDraft] = useState('');
  const [leadError, setLeadError] = useState('');
  const [runResult, setRunResult] = useState<
    Awaited<ReturnType<typeof remindersApi.run>>['data'] | null
  >(null);
  const [logPage, setLogPage] = useState(1);
  const settingsQuery = useQuery({
    queryKey: ['reminders', 'settings'],
    queryFn: ({ signal }) => remindersApi.settings(signal),
    enabled: isAdmin,
  });
  const logQuery = useQuery({
    queryKey: ['reminders', 'log', logPage, 25],
    queryFn: ({ signal }) => remindersApi.log(logPage, 25, undefined, signal),
  });
  const settings = settingsDraft ?? settingsQuery.data?.data;
  const saveMutation = useMutation({
    mutationFn: (payload: ReminderSettings) => remindersApi.updateSettings(payload),
    onSuccess: async (response) => {
      setSettingsDraft(response.data);
      await queryClient.invalidateQueries({ queryKey: ['reminders'] });
      toast.success('Reminder settings saved.');
    },
    onError: (error: Error) => toast.error('Settings could not be saved', error.message),
  });
  const testMutation = useMutation({
    mutationFn: () => remindersApi.sendTest(),
    onSuccess: (response) =>
      toast.success('Test email sent.', `Delivered to ${response.data.recipient}.`),
    onError: (error: Error) => toast.error('Test email failed', error.message),
  });
  const runMutation = useMutation({
    mutationFn: () => remindersApi.run(),
    onSuccess: (response) => {
      setRunResult(response.data);
      void queryClient.invalidateQueries({ queryKey: ['reminders', 'log'] });
      toast.success(
        'Reminder job finished.',
        `${response.data.sent} sent · ${response.data.failed} failed · ${response.data.skipped} skipped.`,
      );
    },
    onError: (error: Error) => toast.error('Reminder job failed', error.message),
  });

  function changeSettings(update: Partial<ReminderSettings>) {
    if (!settings) return;
    setSettingsDraft({ ...settings, ...update });
  }

  function addRecipient() {
    const candidate = emailDraft.trim().toLowerCase();
    if (!validEmail(candidate)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    if (settings?.reminder_recipients.includes(candidate)) {
      setEmailError('This recipient is already in the list.');
      return;
    }
    if (!settings) return;
    changeSettings({ reminder_recipients: [...settings.reminder_recipients, candidate] });
    setEmailDraft('');
    setEmailError('');
  }

  function addLeadDay(raw: string) {
    const day = Number(raw);
    if (!Number.isInteger(day) || day < 1 || day > 365) {
      setLeadError('Lead days must be a whole number from 1 to 365.');
      return;
    }
    if (!settings) return;
    changeSettings({
      reminder_lead_days: [...new Set([...settings.reminder_lead_days, day])].sort((a, b) => a - b),
    });
    setLeadDraft('');
    setLeadError('');
  }

  const columns: DataTableColumn<ReminderLogItem>[] = [
    {
      key: 'sent_at',
      header: 'Sent',
      mobileRole: 'meta',
      render: (row) => formatDateTime(row.sent_at),
    },
    {
      key: 'subscription_name',
      header: 'Subscription',
      mobileRole: 'primary',
      render: (row) => row.subscription_name,
    },
    {
      key: 'recipient',
      header: 'Recipient',
      mobileRole: 'meta',
      render: (row) => <span className="font-mono text-caption">{row.recipient}</span>,
    },
    {
      key: 'renewal_date',
      header: 'Renewal',
      mono: true,
      mobileRole: 'meta',
      render: (row) => formatDate(row.renewal_date),
    },
    {
      key: 'status',
      header: 'Status',
      mobileRole: 'status',
      render: (row) => (
        <span
          className={
            row.status === 'sent'
              ? 'text-ok'
              : row.status === 'failed'
                ? 'text-danger'
                : 'text-secondary'
          }
        >
          {row.status}
        </span>
      ),
    },
    { key: 'error', header: 'Error', mobileRole: 'hidden', render: (row) => row.error || '—' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Reminders" description="Renewal notice settings and delivery history." />
      {isAdmin ? (
        <Panel
          title="Reminder settings"
          description="Recipients receive a digest for subscriptions nearing renewal."
        >
          {settings ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4 border-b border-hairline pb-4">
                <div>
                  <p className="text-table font-medium text-ink">Renewal reminders</p>
                  <p className="text-caption text-secondary">
                    Enable or pause scheduled reminder delivery.
                  </p>
                </div>
                <Switch
                  aria-label="Enable renewal reminders"
                  checked={settings.reminder_enabled}
                  onCheckedChange={(checked) => changeSettings({ reminder_enabled: checked })}
                />
              </div>
              <div>
                <p className="mb-2 text-caption font-medium text-ink">Lead days</p>
                <div className="flex flex-wrap gap-2">
                  {LEAD_DAY_OPTIONS.map((day) => {
                    const selected = settings.reminder_lead_days.includes(day);
                    return (
                      <button
                        type="button"
                        key={day}
                        aria-pressed={selected}
                        onClick={() =>
                          changeSettings({
                            reminder_lead_days: selected
                              ? settings.reminder_lead_days.filter((value) => value !== day)
                              : [...settings.reminder_lead_days, day].sort((a, b) => a - b),
                          })
                        }
                        className={`rounded-sm border px-2.5 py-1 text-caption ${selected ? 'border-accent bg-accent-tint text-accent' : 'border-control bg-surface text-secondary'}`}
                      >
                        {day} days
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2 flex max-w-sm gap-2">
                  <Input
                    aria-label="Custom lead days"
                    inputMode="numeric"
                    value={leadDraft}
                    onChange={(event) => setLeadDraft(event.target.value)}
                    placeholder="Add days (1–365)"
                  />
                  <Button variant="secondary" onClick={() => addLeadDay(leadDraft)}>
                    Add
                  </Button>
                </div>
                {leadError && (
                  <p role="alert" className="mt-1 text-caption text-danger">
                    {leadError}
                  </p>
                )}
              </div>
              <div>
                <p className="mb-2 text-caption font-medium text-ink">Recipients</p>
                <ul className="mb-3 divide-y divide-hairline border-y border-hairline">
                  {settings.reminder_recipients.map((recipient) => (
                    <li
                      key={recipient}
                      className="flex items-center justify-between gap-3 py-2 text-table"
                    >
                      <span className="font-mono text-caption text-ink">{recipient}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${recipient}`}
                        disabled={settings.reminder_recipients.length <= 1}
                        onClick={() =>
                          changeSettings({
                            reminder_recipients: settings.reminder_recipients.filter(
                              (value) => value !== recipient,
                            ),
                          })
                        }
                      >
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
                <div className="flex max-w-xl gap-2">
                  <Input
                    type="email"
                    aria-label="Add reminder recipient"
                    value={emailDraft}
                    onChange={(event) => setEmailDraft(event.target.value)}
                    placeholder="name@company.com"
                  />
                  <Button variant="secondary" onClick={addRecipient}>
                    Add recipient
                  </Button>
                </div>
                {emailError && (
                  <p role="alert" className="mt-1 text-caption text-danger">
                    {emailError}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
                <Button
                  loading={saveMutation.isPending}
                  onClick={() => {
                    if (!settings.reminder_lead_days.length) {
                      setLeadError('Select at least one lead day.');
                      return;
                    }
                    if (!settings.reminder_recipients.length) {
                      setEmailError('Add at least one recipient.');
                      return;
                    }
                    saveMutation.mutate(settings);
                  }}
                >
                  Save settings
                </Button>
                <Button
                  variant="secondary"
                  loading={testMutation.isPending}
                  onClick={() => testMutation.mutate()}
                >
                  Send test email
                </Button>
                <Button
                  variant="secondary"
                  loading={runMutation.isPending}
                  onClick={() => runMutation.mutate()}
                >
                  Run now
                </Button>
              </div>
              {runResult && (
                <div
                  role="status"
                  className="border border-hairline bg-subtle px-3 py-3 text-table"
                >
                  <p className="font-medium text-ink">
                    Last run: {runResult.status.replaceAll('_', ' ')}
                  </p>
                  <p className="mt-1 text-caption text-secondary">
                    {runResult.recipients} recipients · {runResult.sent} sent · {runResult.failed}{' '}
                    failed · {runResult.skipped} skipped
                  </p>
                </div>
              )}
            </div>
          ) : (
            <p role="status" className="text-table text-secondary">
              Loading reminder settings…
            </p>
          )}
        </Panel>
      ) : (
        <Panel title="Reminder access">
          <p className="text-table text-secondary">
            Managers can review delivery history. Only administrators can change settings or run
            reminders.
          </p>
        </Panel>
      )}
      <Panel
        title="Reminder log"
        description="Recent digest attempts, status, and delivery errors."
        noPadding
      >
        <DataTable
          columns={columns}
          rows={logQuery.data?.data ?? []}
          getRowKey={(row) => row.id}
          loading={logQuery.isLoading}
          error={logQuery.error instanceof Error ? logQuery.error.message : null}
          onRetry={() => void logQuery.refetch()}
          meta={logQuery.data?.meta}
          onPageChange={setLogPage}
        />
      </Panel>
      {user?.role === 'manager' && (
        <p className="text-caption text-secondary">Read-only log access for managers.</p>
      )}
    </div>
  );
}
