// packages/shared/services/api.ts
// Unified REST client aligned 100% with crates/yara-core /api/v1/* and /health endpoints.
// Never swallows HTTP errors or fakes success responses.

import { apiUrl } from '../lib/constants';
import type {
  BlockSummary,
  BusArrival,
  CrowdSpikeRequest,
  DelayRequest,
  DropoutRequest,
  FaultRequest,
  FaultResponse,
  KioskResponse,
  NeonRoute,
  NeonStop,
  RoutesResponse,
  StopArrivalsResponse,
  SystemHealth,
  TransitSnapshot,
  VehicleTelemetry,
  VehiclesListResponse,
} from '../lib/types';

export class YaraApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'YaraApiError';
    this.status = status;
    this.code = code;
  }
}

interface StructuredErrorBody {
  error?: { code?: string; message?: string };
}

async function fetchJson<T>(path: string, options?: RequestInit, baseUrl?: string): Promise<T> {
  const url = apiUrl(path, baseUrl);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string> | undefined) ?? {}),
  };

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    let message = `HTTP ${res.status} ${res.statusText || 'Request failed'}`.trim();
    try {
      const body = (await res.json()) as StructuredErrorBody;
      if (body?.error?.code) code = body.error.code;
      if (body?.error?.message) message = body.error.message;
    } catch {
      // non-JSON error body
    }
    throw new YaraApiError(res.status, code, message);
  }
  return res.json() as Promise<T>;
}

function adminHeaders(adminToken?: string): Record<string, string> {
  if (adminToken && adminToken.trim()) {
    return { 'X-Admin-Token': adminToken.trim() };
  }
  return {};
}

// Health & System Status
export async function getSystemHealth(baseUrl?: string): Promise<SystemHealth> {
  return fetchJson<SystemHealth>('/health', undefined, baseUrl);
}

export async function getSimHealth(baseUrl?: string): Promise<SystemHealth> {
  return getSystemHealth(baseUrl);
}

// ETA & Block Telemetry
export async function getETA(baseUrl?: string): Promise<TransitSnapshot> {
  return fetchJson<TransitSnapshot>('/api/v1/eta', undefined, baseUrl);
}

export async function getBlocks(baseUrl?: string): Promise<BlockSummary[]> {
  return fetchJson<BlockSummary[]>('/api/v1/blocks', undefined, baseUrl);
}

// Vehicles & City Feeds
export async function getVehiclesList(
  city?: 'sim' | 'delhi' | 'chennai' | 'all',
  limit?: number,
  baseUrl?: string
): Promise<VehiclesListResponse> {
  const params = new URLSearchParams();
  if (city) params.set('city', city);
  if (limit && limit > 0) params.set('limit', String(limit));
  const qs = params.toString();
  return fetchJson<VehiclesListResponse>(`/api/v1/vehicles${qs ? `?${qs}` : ''}`, undefined, baseUrl);
}

export async function getVehicles(baseUrl?: string): Promise<VehicleTelemetry[]> {
  const res = await getVehiclesList('sim', undefined, baseUrl);
  return res.vehicles;
}

export async function getVehicle(id: string, baseUrl?: string): Promise<VehicleTelemetry> {
  return fetchJson<VehicleTelemetry>(`/api/v1/vehicles/${encodeURIComponent(id)}`, undefined, baseUrl);
}

// Canonical Fault Injection (POST /api/v1/vehicles/{id}/fault)
export async function injectFault(
  vehicleId: string,
  fault: FaultRequest,
  adminToken?: string,
  baseUrl?: string
): Promise<FaultResponse> {
  return fetchJson<FaultResponse>(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/fault`,
    {
      method: 'POST',
      headers: adminHeaders(adminToken),
      body: JSON.stringify(fault),
    },
    baseUrl
  );
}

export async function injectDelay(
  vehicleId: string,
  body: DelayRequest,
  adminToken?: string,
  baseUrl?: string
): Promise<VehicleTelemetry> {
  const res = await injectFault(vehicleId, { kind: 'delay', seconds: body.seconds }, adminToken, baseUrl);
  return res.vehicle;
}

export async function injectDropout(
  vehicleId: string,
  body: DropoutRequest,
  adminToken?: string,
  baseUrl?: string
): Promise<VehicleTelemetry> {
  const res = await injectFault(
    vehicleId,
    { kind: 'gnss_dropout', duration_s: body.duration_s },
    adminToken,
    baseUrl
  );
  return res.vehicle;
}

export async function injectCrowdSpike(
  vehicleId: string,
  body: CrowdSpikeRequest,
  adminToken?: string,
  baseUrl?: string
): Promise<VehicleTelemetry> {
  const res = await injectFault(
    vehicleId,
    { kind: 'crowd_spike', band: body.band, duration_s: body.duration_s },
    adminToken,
    baseUrl
  );
  return res.vehicle;
}

export async function resetPipeline(
  adminToken?: string,
  baseUrl?: string
): Promise<{ ok: boolean; snapshot: TransitSnapshot }> {
  return fetchJson<{ ok: boolean; snapshot: TransitSnapshot }>(
    '/api/v1/reset',
    {
      method: 'POST',
      headers: adminHeaders(adminToken),
    },
    baseUrl
  );
}

// Routes, Stops, Arrivals & Kiosk
export async function getRoutes(
  page = 1,
  limit = 50,
  q?: string,
  baseUrl?: string
): Promise<RoutesResponse & { totalPages: number }> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (q && q.trim()) params.set('q', q.trim());
  const data = await fetchJson<RoutesResponse>(`/api/v1/routes?${params.toString()}`, undefined, baseUrl);
  return { ...data, totalPages: data.pages };
}

export async function searchRoutes(q: string, baseUrl?: string): Promise<NeonRoute[]> {
  if (!q.trim()) return [];
  const data = await getRoutes(1, 20, q, baseUrl);
  return data.routes;
}

export async function getRouteStops(
  routeId: string,
  direction = 0,
  baseUrl?: string
): Promise<NeonStop[]> {
  const data = await fetchJson<{ stops: NeonStop[] }>(
    `/api/v1/routes/${encodeURIComponent(routeId)}/stops?direction=${direction}`,
    undefined,
    baseUrl
  );
  return data.stops ?? [];
}

export async function searchStops(q: string, limit = 20, baseUrl?: string): Promise<NeonStop[]> {
  if (!q.trim()) return [];
  const data = await fetchJson<{ stops: NeonStop[] }>(
    `/api/v1/stops/search?q=${encodeURIComponent(q)}&limit=${limit}`,
    undefined,
    baseUrl
  );
  return data.stops ?? [];
}

export async function getNearbyStops(
  lat: number,
  lon: number,
  limit = 5,
  baseUrl?: string
): Promise<NeonStop[]> {
  const data = await fetchJson<{ stops: NeonStop[] }>(
    `/api/v1/stops/nearby?lat=${lat}&lon=${lon}&limit=${limit}`,
    undefined,
    baseUrl
  );
  return data.stops ?? [];
}

export async function getStopArrivals(
  stopId: string,
  baseUrl?: string
): Promise<StopArrivalsResponse> {
  return fetchJson<StopArrivalsResponse>(
    `/api/v1/stops/${encodeURIComponent(stopId)}/arrivals`,
    undefined,
    baseUrl
  );
}

export async function getKioskData(stopId: string, baseUrl?: string): Promise<KioskResponse> {
  return fetchJson<KioskResponse>(
    `/api/v1/kiosk/${encodeURIComponent(stopId)}`,
    undefined,
    baseUrl
  );
}

// Keep BusArrival re-exported usage clean
export type { BusArrival };
