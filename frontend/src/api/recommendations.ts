import { apiRequest } from '@/lib/api';
import type { CostRecommendationEnvelope, CostRecommendationResult } from '@/types/api';

export const recommendationsApi = {
  async get(signal?: AbortSignal): Promise<CostRecommendationEnvelope> {
    const response = await apiRequest<CostRecommendationResult>('/recommendations', {
      method: 'GET',
      signal,
    });
    return {
      data: response.data,
      meta: { caption: response.data.summary.caption },
    };
  },
};
