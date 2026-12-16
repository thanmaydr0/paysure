import { AlertCircle, RotateCw } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './Button';

export interface ErrorStateProps {
  title?: string;
  message?: string;
  hint?: string;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}

export function ErrorState({
  title = 'Unable to load records',
  message = 'The server did not return the requested data.',
  hint = 'Check your connection and retry.',
  onRetry,
  retrying = false,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-md border border-danger-border bg-danger-tint/45 px-6 py-10 text-center',
        className,
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-danger-border bg-surface text-danger">
        <AlertCircle size={20} strokeWidth={1.5} aria-hidden="true" />
      </div>
      <p className="text-base font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-md text-table text-secondary">{message}</p>
      {hint && <p className="mt-1 max-w-md text-caption text-secondary">{hint}</p>}
      {onRetry && (
        <div className="mt-4">
          <Button
            variant="secondary"
            size="sm"
            onClick={onRetry}
            loading={retrying}
            leftIcon={<RotateCw size={14} strokeWidth={1.5} />}
          >
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}
