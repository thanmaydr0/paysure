import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { assetsApi } from '@/api';
import {
  ASSET_CATEGORIES,
  normalizeMoneyDecimal,
  type AssetFormValues,
} from '@/components/assets/asset-schema';
import { AssetForm } from '@/components/assets/AssetForm';
import { Button, ConfirmDialog, PageHeader, Panel, useToast } from '@/components/ui';
import { useUnsavedChangesGuard } from '@/hooks/useUnsavedChangesGuard';
import { invalidateAssetQueries, queryKeys } from '@/lib/queryKeys';

export function AssetCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [isDirty, setIsDirty] = useState(false);

  const metaQuery = useQuery({
    queryKey: queryKeys.assets.meta(),
    queryFn: ({ signal }) => assetsApi.meta(signal),
    staleTime: 5 * 60_000,
  });

  const createMutation = useMutation({
    mutationFn: (values: AssetFormValues) =>
      assetsApi.create({
        asset_code: values.asset_code,
        asset_name: values.asset_name,
        asset_category: values.asset_category,
        brand: values.brand,
        model: values.model,
        serial_number: values.serial_number,
        purchase_date: values.purchase_date,
        purchase_price: normalizeMoneyDecimal(values.purchase_price),
        warranty_expiry_date: values.warranty_expiry_date,
        notes: values.notes,
      }),
    onSuccess: (response) => {
      const created = response.data;
      setIsDirty(false);
      invalidateAssetQueries(queryClient, { assetId: created.id });
      toast.success(`Asset ${created.asset_code} registered.`);
      navigate(`/assets/${created.id}`);
    },
  });

  const guard = useUnsavedChangesGuard(isDirty && !createMutation.isSuccess);
  const categories = metaQuery.data?.data.categories ?? ASSET_CATEGORIES;

  return (
    <div className="max-w-[720px] space-y-4">
      <PageHeader
        breadcrumb={
          <Link to="/assets" className="inline-flex items-center gap-1 hover:text-accent">
            <ArrowLeft size={12} strokeWidth={1.75} />
            <span>IT Assets</span>
          </Link>
        }
        title="New asset"
        description="Register a hardware unit in the ledger. Status starts as Available."
        actions={
          <Button variant="secondary" onClick={() => guard.requestNavigation('/assets')}>
            Back to assets
          </Button>
        }
      />

      <Panel
        title="Asset details"
        description="All required fields match audit and procurement rules."
      >
        <AssetForm
          mode="create"
          categories={categories}
          submitting={createMutation.isPending}
          serverError={createMutation.error}
          submitLabel="Register asset"
          onDirtyChange={setIsDirty}
          onCancel={() => guard.requestNavigation('/assets')}
          onSubmit={(values) => {
            createMutation.mutate(values);
          }}
        />
      </Panel>

      <ConfirmDialog
        open={guard.confirmOpen}
        onOpenChange={guard.setConfirmOpen}
        title="Discard unsaved changes?"
        description="You have entered unsaved asset details. Leaving this page will discard them."
        confirmLabel="Leave page"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={guard.confirmLeave}
      />
    </div>
  );
}
