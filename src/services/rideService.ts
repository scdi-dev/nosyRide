import type {
  AiEstimateResult,
  AiSettings,
  City,
  CityId,
  EstimateResponse,
  LanguageCode,
  Place,
} from '../types/ride';
import {apiRequest} from './apiClient';

export interface HealthResponse {
  ok: boolean;
  service: string;
  externalProviders: {
    aiConfigured?: boolean;
  };
  timestamp: string;
}

export async function fetchHealth(): Promise<HealthResponse> {
  return apiRequest<HealthResponse>('/api/health');
}

export async function fetchCities(): Promise<City[]> {
  const data = await apiRequest<{cities: City[]}>('/api/cities');
  return data.cities;
}

export async function searchPlaces(cityId: CityId, query: string): Promise<Place[]> {
  const params = new URLSearchParams({city: cityId, q: query});
  const data = await apiRequest<{places: Place[]}>(`/api/places/search?${params.toString()}`);
  return data.places;
}

export async function requestEstimate(
  cityId: CityId,
  pickupId: string,
  dropoffId: string,
): Promise<EstimateResponse> {
  return apiRequest<EstimateResponse>('/api/estimates', {
    method: 'POST',
    body: JSON.stringify({cityId, pickupId, dropoffId}),
  });
}

export async function requestAiEstimate(params: {
  cityId: CityId;
  pickupId: string;
  dropoffId: string;
  language: LanguageCode;
  aiSettings: AiSettings;
}): Promise<AiEstimateResult> {
  return apiRequest<AiEstimateResult>('/api/ai/estimate', {
    method: 'POST',
    body: JSON.stringify({
      cityId: params.cityId,
      pickupId: params.pickupId,
      dropoffId: params.dropoffId,
      language: params.language,
      peakSurchargePct: params.aiSettings.peakSurchargePct,
      nightSurchargePct: params.aiSettings.nightSurchargePct,
      rainSurchargePct: params.aiSettings.rainSurchargePct,
      localContextNote: params.aiSettings.localContextNote,
    }),
  });
}
