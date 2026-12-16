import { apiDownload, apiFetchBlob, apiRequest } from '@/lib/api';
import type {
  ApiEnvelope,
  Asset,
  AssetAssignRequest,
  AssetCreateRequest,
  AssetDetail,
  AssetHistory,
  AssetListParams,
  AssetMeta,
  AssetUnassignRequest,
  AssetUpdateRequest,
} from '@/types/api';

export const assetsApi = {
  list(params: AssetListParams = {}, signal?: AbortSignal): Promise<ApiEnvelope<Asset[]>> {
    return apiRequest<Asset[]>('/assets', {
      method: 'GET',
      query: { ...params },
      signal,
    });
  },

  meta(signal?: AbortSignal): Promise<ApiEnvelope<AssetMeta>> {
    return apiRequest<AssetMeta>('/assets/meta', {
      method: 'GET',
      signal,
    });
  },

  get(assetId: number, signal?: AbortSignal): Promise<ApiEnvelope<AssetDetail>> {
    return apiRequest<AssetDetail>(`/assets/${assetId}`, {
      method: 'GET',
      signal,
    });
  },

  create(payload: AssetCreateRequest, signal?: AbortSignal): Promise<ApiEnvelope<Asset>> {
    return apiRequest<Asset>('/assets', {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  update(
    assetId: number,
    payload: AssetUpdateRequest,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<Asset>> {
    return apiRequest<Asset>(`/assets/${assetId}`, {
      method: 'PATCH',
      body: payload,
      signal,
    });
  },

  assign(
    assetId: number,
    payload: AssetAssignRequest,
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<Asset>> {
    return apiRequest<Asset>(`/assets/${assetId}/assign`, {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  unassign(
    assetId: number,
    payload: AssetUnassignRequest = {},
    signal?: AbortSignal,
  ): Promise<ApiEnvelope<Asset>> {
    return apiRequest<Asset>(`/assets/${assetId}/unassign`, {
      method: 'POST',
      body: payload,
      signal,
    });
  },

  history(assetId: number, signal?: AbortSignal): Promise<ApiEnvelope<AssetHistory[]>> {
    return apiRequest<AssetHistory[]>(`/assets/${assetId}/history`, {
      method: 'GET',
      signal,
    });
  },

  async fetchQrBlobUrl(assetId: number, signal?: AbortSignal): Promise<string> {
    const { blob } = await apiFetchBlob(`/assets/${assetId}/qr.png`, undefined, signal);
    return URL.createObjectURL(blob);
  },

  exportCsv(
    query: Record<string, string | number | boolean | undefined | null>,
    signal?: AbortSignal,
  ): Promise<void> {
    return apiDownload('/exports/assets.csv', 'assets.csv', signal, query);
  },

  downloadQrPng(assetId: number, assetCode: string, signal?: AbortSignal): Promise<void> {
    return apiDownload(`/assets/${assetId}/qr.png`, `${assetCode}_qr.png`, signal);
  },

  labelPdf(assetId: number, signal?: AbortSignal) {
    return apiFetchBlob(`/assets/${assetId}/label.pdf`, undefined, signal);
  },

  qrSheetPdf(assetIds: number[], signal?: AbortSignal) {
    return apiFetchBlob('/assets/qr-sheet.pdf', { ids: assetIds.join(',') }, signal);
  },
};
