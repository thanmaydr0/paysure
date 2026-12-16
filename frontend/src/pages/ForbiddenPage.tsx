import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, EmptyState, PageHeader, Panel } from '@/components/ui';

export function ForbiddenPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Access restricted"
        description="Your account role does not include permission for this section."
      />
      <Panel>
        <EmptyState
          icon={ShieldAlert}
          title="403 — Administrator permission required"
          description="Ask a workspace administrator if you need access to user accounts or reminder controls."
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
