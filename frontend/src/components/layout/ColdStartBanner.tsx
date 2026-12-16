import { Spinner } from '@/components/ui';
import { useColdStartBanner } from '@/lib/api';

export function ColdStartBanner() {
  const isWakingUp = useColdStartBanner();

  if (!isWakingUp) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2.5 border-b border-warn-border bg-warn-tint px-4 py-2 text-caption font-medium text-ink"
    >
      <Spinner size="sm" className="text-warn" />
      <span>Server is waking up. This can take up to a minute on the free plan.</span>
    </div>
  );
}
