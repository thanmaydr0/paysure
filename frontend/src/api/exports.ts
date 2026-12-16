import { apiDownload } from '@/lib/api';

type ExportQuery = Record<string, string | number | boolean | undefined | null>;

export const exportsApi = {
  assignmentHistory(query: ExportQuery, signal?: AbortSignal): Promise<void> {
    return apiDownload('/exports/assignment-history.csv', 'assignment-history.csv', signal, query);
  },

  renewalHistory(query: ExportQuery, signal?: AbortSignal): Promise<void> {
    return apiDownload('/exports/renewal-history.csv', 'renewal-history.csv', signal, query);
  },
};
