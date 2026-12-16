import { Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, EmptyState, PageHeader, Panel } from '@/components/ui';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-workspace space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Page not found"
        description="The requested route does not exist in this workspace."
      />
      <Panel>
        <EmptyState
          icon={Compass}
          title="404 — Route not found"
          description="Verify the URL or return to the overview ledger."
          action={
            <Link to="/">
              <Button variant="secondary">Return to overview</Button>
            </Link>
          }
        />
      </Panel>
    </div>
  );
}
