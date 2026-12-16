import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { subscriptionsApi } from '@/api';
import { normalizeMoneyDecimal } from '@/components/assets/asset-schema';
import {
  BILLING_CYCLES,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_STATUSES,
  type SubscriptionFormValues,
} from '@/components/subscriptions/subscription-schema';
import { SubscriptionForm } from '@/components/subscriptions/SubscriptionForm';
import { Button, ConfirmDialog, PageHeader, Panel, useToast } from '@/components/ui';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { invalidateSubscriptionQueries, queryKeys } from '@/lib/queryKeys';

export function SubscriptionCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [isDirty, setIsDirty] = useState(false);

  const metaQuery = useQuery({
    queryKey: queryKeys.subscriptions.meta(),
    queryFn: ({ signal }) => subscriptionsApi.meta(signal),
    staleTime: 5 * 60_000,
  });

  const createMutation = useMutation({
    mutationFn: (values: SubscriptionFormValues) =>
      subscriptionsApi.create({
        subscription_name: values.subscription_name,
        service_provider: values.service_provider,
        subscription_category: values.subscription_category,
        subscription_cost: normalizeMoneyDecimal(values.subscription_cost),
        billing_cycle: values.billing_cycle,
        subscription_start_date: values.subscription_start_date,
        next_renewal_date: values.next_renewal_date,
        total_licenses: values.total_licenses,
        used_licenses: values.used_licenses,
        subscription_status: values.subscription_status,
        auto_renewal: values.auto_renewal,
        notes: values.notes,
      }),
    onSuccess: (response) => {
      const created = response.data;
      setIsDirty(false);
      invalidateSubscriptionQueries(queryClient, created.id);
      toast.success(`Subscription ${created.subscription_name} created.`);
      navigate(`/subscriptions/${created.id}`);
    },
  });

  const guard = useUnsavedChangesGuard(isDirty && !createMutation.isSuccess);
  const categories = metaQuery.data?.data.categories ?? SUBSCRIPTION_CATEGORIES;
  const cycles = metaQuery.data?.data.cycles ?? BILLING_CYCLES;
  const statuses = metaQuery.data?.data.statuses ?? SUBSCRIPTION_STATUSES;

  return (
    <div className="max-w-[760px] space-y-4">
      <PageHeader
        breadcrumb={
          <Link to="/subscriptions" className="inline-flex items-center gap-1 hover:text-accent">
            <ArrowLeft size={12} strokeWidth={1.75} />
            <span>Subscriptions</span>
          </Link>
        }
        title="New subscription"
        description="Register a recurring software commitment and seat allocation."
        actions={
          <Button variant="secondary" onClick={() => guard.requestNavigation('/subscriptions')}>
            Back to subscriptions
          </Button>
        }
      />

      <Panel
        title="Subscription details"
        description="Billing equivalents and utilization metrics update automatically."
      >
        <SubscriptionForm
          mode="create"
          categories={categories}
          cycles={cycles}
          statuses={statuses}
          submitting={createMutation.isPending}
          serverError={createMutation.error}
          submitLabel="Create subscription"
          onDirtyChange={setIsDirty}
          onCancel={() => guard.requestNavigation('/subscriptions')}
          onSubmit={(values) => {
            createMutation.mutate(values);
          }}
        />
      </Panel>

      <ConfirmDialog
        open={guard.confirmOpen}
        onOpenChange={guard.setConfirmOpen}
        title="Discard unsaved changes?"
        description="You have entered unsaved subscription details. Leaving this page will discard them."
        confirmLabel="Leave page"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={guard.confirmLeave}
      />
    </div>
  );
}
