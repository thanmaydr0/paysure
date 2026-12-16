import { useMutation, useQueryClient } from '@tanstack/react-query';
import { subscriptionsApi } from '@/api';
import { ConfirmDialog, useToast } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { invalidateSubscriptionQueries } from '@/lib/queryKeys';
import type { Subscription, SubscriptionRenewalResult } from '@/types/api';
import { addBillingCycle } from './subscription-calc';

export interface RenewSubscriptionDialogProps {
  subscription: Subscription | null;
  idempotencyKey: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRenewed?: (result: SubscriptionRenewalResult) => void;
}

export function RenewSubscriptionDialog({
  subscription,
  idempotencyKey,
  open,
  onOpenChange,
  onRenewed,
}: RenewSubscriptionDialogProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const renewMutation = useMutation({
    mutationFn: ({ id, key }: { id: number; key: string }) => subscriptionsApi.renew(id, key),
    onSuccess: (response) => {
      const updated = response.data.subscription;
      invalidateSubscriptionQueries(queryClient, updated.id);
      toast.success(
        `${updated.subscription_name} renewed`,
        `Next renewal moved to ${formatDate(updated.next_renewal_date)}.`,
      );
      onRenewed?.(response.data);
      onOpenChange(false);
    },
    onError: (caught) => {
      const message = caught instanceof ApiError ? caught.message : 'Unable to renew subscription.';
      toast.error('Renewal failed', message);
    },
  });

  const currentRenewal = subscription ? formatDate(subscription.next_renewal_date) : '';
  const targetIso = subscription
    ? addBillingCycle(subscription.next_renewal_date, subscription.billing_cycle)
    : '';
  const nextRenewal = targetIso ? formatDate(targetIso) : '';

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && renewMutation.isPending) return;
        onOpenChange(nextOpen);
      }}
      title={subscription ? `Renew ${subscription.subscription_name}?` : 'Renew subscription?'}
      description={
        subscription
          ? `Next renewal will move from ${currentRenewal} to ${nextRenewal}.`
          : 'Advance subscription by one billing cycle.'
      }
      confirmLabel="Confirm renewal"
      tone="primary"
      loading={renewMutation.isPending}
      onConfirm={() => {
        if (subscription) {
          renewMutation.mutate({ id: subscription.id, key: idempotencyKey });
        }
      }}
    />
  );
}
