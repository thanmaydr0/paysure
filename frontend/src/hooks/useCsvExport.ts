import { useState } from 'react';
import { useToast } from '@/components/ui';
import { ApiError } from '@/lib/api';

export function useCsvExport() {
  const toast = useToast();
  const [isDownloading, setIsDownloading] = useState(false);

  async function download(action: () => Promise<void>, label: string): Promise<void> {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      await action();
      toast.success(`${label} CSV downloaded.`);
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'The CSV could not be downloaded. Try again.';
      toast.error(`${label} export failed`, message);
    } finally {
      setIsDownloading(false);
    }
  }

  return { download, isDownloading };
}
