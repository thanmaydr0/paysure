import { Layers, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCan } from '@/auth/auth-context';
import { Button, EmptyState, PageHeader, Panel } from '@/components/ui';

export interface ShellPlaceholderPageProps {
  title: string;
  description: string;
  icon?: LucideIcon;
  emptyTitle?: string;
  emptyDescription?: string;
  primaryActionLabel?: string;
  primaryActionTo?: string;
}

export function ShellPlaceholderPage({
  title,
  description,
  icon = Layers,
  emptyTitle = 'Workspace shell ready',
  emptyDescription = 'This section uses the shared ledger foundation and will receive domain tables and forms next.',
  primaryActionLabel,
  primaryActionTo,
}: ShellPlaceholderPageProps) {
  const canWrite = useCan('write');

  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        description={description}
        actions={
          primaryActionLabel && primaryActionTo && canWrite ? (
            <Link to={primaryActionTo}>
              <Button variant="primary">{primaryActionLabel}</Button>
            </Link>
          ) : undefined
        }
      />

      <Panel>
        <EmptyState icon={icon} title={emptyTitle} description={emptyDescription} />
      </Panel>
    </div>
  );
}
