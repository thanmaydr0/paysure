import { useCallback, useMemo, useState, type ReactNode } from 'react';
import * as ToastPrimitive from '@radix-ui/react-toast';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { ToastContext, type ToastContextValue, type ToastInput } from './toast-context';

interface ToastRecord extends ToastInput {
  id: string;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback((toast: ToastInput) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      showToast,
      success(title, description) {
        showToast({ tone: 'success', title, description });
      },
      error(title, description) {
        showToast({ tone: 'error', title, description });
      },
    }),
    [showToast],
  );

  return (
    <ToastContext.Provider value={value}>
      <ToastPrimitive.Provider duration={4000} swipeDirection="right">
        {children}
        {toasts.map((item) => {
          const isError = item.tone === 'error';
          return (
            <ToastPrimitive.Root
              key={item.id}
              duration={4000}
              onOpenChange={(open) => {
                if (!open) removeToast(item.id);
              }}
              className={cn(
                'animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-md border bg-surface p-3.5 shadow-floating',
                isError ? 'border-danger-border' : 'border-hairline',
              )}
            >
              <span className="mt-0.5 shrink-0">
                {isError ? (
                  <AlertCircle
                    size={16}
                    strokeWidth={1.5}
                    className="text-danger"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    size={16}
                    strokeWidth={1.5}
                    className="text-ok"
                    aria-hidden="true"
                  />
                )}
              </span>

              <div className="min-w-0 flex-1">
                <ToastPrimitive.Title className="text-table font-medium text-ink">
                  {item.title}
                </ToastPrimitive.Title>
                {item.description && (
                  <ToastPrimitive.Description className="mt-0.5 text-caption text-secondary">
                    {item.description}
                  </ToastPrimitive.Description>
                )}
              </div>

              <ToastPrimitive.Close asChild>
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm text-secondary hover:bg-subtle hover:text-ink"
                >
                  <X size={14} strokeWidth={1.5} />
                </button>
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}
        <ToastPrimitive.Viewport className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[360px] max-w-[calc(100vw-32px)] flex-col gap-2 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}
