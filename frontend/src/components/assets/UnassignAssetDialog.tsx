import { useMutation, useQueryClient } from '@tanstack/react-query';
import { assetsApi } from '@/api';
import { ConfirmDialog, useToast } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { invalidateAssetQueries } from '@/lib/queryKeys';
import type { Asset } from '@/types/api';

export interface UnassignAssetDialogProps {
  asset: Asset | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUnassigned?: (asset: Asset) => void;
}

export function UnassignAssetDialog({
  asset,
  open,
  onOpenChange,
  onUnassigned,
}: UnassignAssetDialogProps) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const previousEmployeeId = asset?.assigned_employee_id;

  const unassignMutation = useMutation({
    mutationFn: (assetId: number) =>
      assetsApi.unassign(assetId, { note: 'Unassigned via IT Assets ledger' }),
    onSuccess: (response) => {
      const updated = response.data;
      invalidateAssetQueries(queryClient, {
        assetId: updated.id,
        employeeIds: [previousEmployeeId],
      });
      toast.success(`Asset ${updated.asset_code} unassigned.`);
      onUnassigned?.(updated);
      onOpenChange(false);
    },
    onError: (caught) => {
      const msg = caught instanceof ApiError ? caught.message : 'Unable to unassign asset.';
      toast.error('Unassignment failed', msg);
    },
  });

  const holderName = asset?.assigned_employee?.employee_name ?? 'the current holder';

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && unassignMutation.isPending) return;
        onOpenChange(nextOpen);
      }}
      title={asset ? `Unassign ${asset.asset_code} from ${holderName}?` : 'Unassign asset?'}
      description="The asset status will return to Available and this event will be recorded in the assignment history."
      confirmLabel="Unassign asset"
      tone="danger"
      loading={unassignMutation.isPending}
      onConfirm={() => {
        if (asset) {
          unassignMutation.mutate(asset.id);
        }
      }}
    />
  );
}
