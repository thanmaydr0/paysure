import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export interface UnsavedGuardState {
  confirmOpen: boolean;
  setConfirmOpen: (open: boolean) => void;
  requestNavigation: (to: string) => void;
  confirmLeave: () => void;
}

/**
 * Protects dirty forms against accidental tab close and in-app link navigation
 * while remaining compatible with both BrowserRouter and MemoryRouter.
 */
export function useUnsavedChangesGuard(isDirty: boolean): UnsavedGuardState {
  const navigate = useNavigate();
  const location = useLocation();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingTarget, setPendingTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!isDirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty) return;

    function handleDocumentClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;
      if (anchor.hasAttribute('download')) return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref || rawHref.startsWith('#')) return;

      let url: URL;
      try {
        url = new URL(anchor.href, window.location.origin);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;

      const nextPath = `${url.pathname}${url.search}${url.hash}`;
      const currentPath = `${location.pathname}${location.search}${location.hash}`;
      if (nextPath === currentPath) return;

      event.preventDefault();
      event.stopPropagation();
      setPendingTarget(nextPath);
      setConfirmOpen(true);
    }

    document.addEventListener('click', handleDocumentClick, true);
    return () => document.removeEventListener('click', handleDocumentClick, true);
  }, [isDirty, location.hash, location.pathname, location.search]);

  const requestNavigation = useCallback(
    (to: string) => {
      if (!isDirty) {
        navigate(to);
        return;
      }
      setPendingTarget(to);
      setConfirmOpen(true);
    },
    [isDirty, navigate],
  );

  const confirmLeave = useCallback(() => {
    const destination = pendingTarget;
    setConfirmOpen(false);
    setPendingTarget(null);
    if (destination) {
      navigate(destination);
    }
  }, [navigate, pendingTarget]);

  return {
    confirmOpen,
    setConfirmOpen,
    requestNavigation,
    confirmLeave,
  };
}
