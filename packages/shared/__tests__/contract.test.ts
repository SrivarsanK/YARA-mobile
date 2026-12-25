import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resolveApiUrl, apiUrl } from '../lib/constants';
import {
  CACHE_KEYS,
  createBrowserStorageAdapter,
  loadCachedValue,
  saveCachedValue,
  clearCachedValue,
  scopedCacheKey,
  setCacheStorageAdapter,
} from '../lib/offlineCache';
import {
  getSystemHealth,
  getVehicles,
  getRoutes,
  injectFault,
  injectDelay,
  resetPipeline,
  getStopArrivals,
  getKioskData,
  YaraApiError,
} from '../services/api';
import { getDataSourceDisplay } from '../lib/dataSource';
import { isValidTransitSnapshot } from '../lib/snapshot';
import {
  DEFAULT_MOBILE_BASEMAP,
  LEAFLET_CDN_SOURCES,
  MOBILE_BASEMAP_STYLES,
  MOBILE_FALLBACK_ORDER,
  getMobileBasemap,
  getNextMobileFallbackBasemap,
  type MobileBasemapId,
} from '../lib/basemaps';

describe('constants & env resolution', () => {
  it('ALWAYS prefers EXPO_PUBLIC_API_URL before browser window.location.hostname', () => {
    const res = resolveApiUrl('https://yara-core.onrender.com///', {
      protocol: 'https:',
      hostname: 'yara-web.vercel.app',
      port: '',
    });
    expect(res).toEqual({
      baseUrl: 'https://yara-core.onrender.com',
      configured: true,
      source: 'env',
    });
  });

  it('never falls back to a hardcoded private LAN IP when unset', () => {
    const res = resolveApiUrl('', {
      protocol: 'https:',
      hostname: 'yara-web.vercel.app',
      port: '',
    });
    expect(res.configured).toBe(false);
    expect(res.baseUrl).toBe('');
    expect(res.baseUrl).not.toContain('172.16.8.126');
  });

  it('throws clear error when building URL with unconfigured base', () => {
    expect(() => apiUrl('/api/v1/vehicles', '')).toThrow(/EXPO_PUBLIC_API_URL/);
  });

  it('allows local development on localhost:8080 when env is empty', () => {
    const res = resolveApiUrl('', {
      protocol: 'http:',
      hostname: 'localhost',
      port: '8081',
    });
    expect(res.configured).toBe(true);
    expect(res.baseUrl).toBe('http://localhost:8080');
  });
});

describe('offlineCache', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    setCacheStorageAdapter({
      async getItem(k) {
        return store.get(k) ?? null;
      },
      async setItem(k, v) {
        store.set(k, v);
      },
      async removeItem(k) {
        store.delete(k);
      },
    });
  });

  afterEach(() => {
    setCacheStorageAdapter(null);
  });

  it('persists and loads cached snapshots with timestamp', async () => {
    await saveCachedValue(CACHE_KEYS.TRANSIT_SNAPSHOT, { ts: 12345 }, 999999);
    const loaded = await loadCachedValue<{ ts: number }>(CACHE_KEYS.TRANSIT_SNAPSHOT);
    expect(loaded).toEqual({ value: { ts: 12345 }, cachedAt: 999999 });

    await clearCachedValue(CACHE_KEYS.TRANSIT_SNAPSHOT);
    expect(await loadCachedValue(CACHE_KEYS.TRANSIT_SNAPSHOT)).toBeNull();
  });

  it('reads back memory fallback values when localStorage.setItem throws', async () => {
    const backing = new Map<string, string>([['k', 'stale']]);
    const flakyStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
      getItem: (k) => backing.get(k) ?? null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: (k) => {
        backing.delete(k);
      },
    };
    const adapter = createBrowserStorageAdapter(flakyStorage);
    await adapter.setItem('k', 'fresh-in-memory');
    expect(await adapter.getItem('k')).toBe('fresh-in-memory');
    await adapter.removeItem('k');
    expect(await adapter.getItem('k')).toBeNull();
  });

  it('scopes cache keys by backend deployment URL while preserving path case', () => {
    const prodKey = scopedCacheKey(CACHE_KEYS.TRANSIT_SNAPSHOT, 'https://yara-prod.onrender.com/');
    const stagingKey = scopedCacheKey(CACHE_KEYS.TRANSIT_SNAPSHOT, 'https://yara-staging.onrender.com');
    expect(prodKey).not.toBe(stagingKey);
    expect(prodKey).toBe(scopedCacheKey(CACHE_KEYS.TRANSIT_SNAPSHOT, 'HTTPS://YARA-PROD.ONRENDER.COM'));

    const tenantUpper = scopedCacheKey(CACHE_KEYS.TRANSIT_SNAPSHOT, 'https://yara.example.com/TenantA/');
    const tenantLower = scopedCacheKey(CACHE_KEYS.TRANSIT_SNAPSHOT, 'https://yara.example.com/tenanta');
    expect(tenantUpper).not.toBe(tenantLower);
    expect(tenantUpper).toBe(
      scopedCacheKey(CACHE_KEYS.TRANSIT_SNAPSHOT, 'HTTPS://YARA.EXAMPLE.COM/TenantA')
    );
  });
});

describe('canonical yara-core /api/v1/* contract client', () => {
  const BASE = 'https://yara.example.com';

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls GET /health for subsystem health', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: 'ok', service: 'yara-core', vehicle_count: 4 }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const health = await getSystemHealth(BASE);
    expect(health.status).toBe('ok');
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/health`,
      expect.any(Object)
    );
  });

  it('unwraps vehicles from canonical GET /api/v1/vehicles', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        city: 'sim',
        data_source: 'simulated_kalman',
        is_live_gps: false,
        total: 1,
        vehicles: [{ vehicle_id: 'BUS-001', block_id: 'block_001' }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const vehicles = await getVehicles(BASE);
    expect(vehicles).toHaveLength(1);
    expect(vehicles[0].vehicle_id).toBe('BUS-001');
    expect(fetchMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/vehicles?city=sim`,
      expect.any(Object)
    );
  });

  it('dispatches canonical POST /api/v1/vehicles/{id}/fault and propagates real HTTP errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      json: async () => ({
        error: { code: 'UNAUTHORIZED', message: 'Invalid or missing admin token' },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      injectDelay('BUS-001', { seconds: 300 }, undefined, BASE)
    ).rejects.toMatchObject({
      name: 'YaraApiError',
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Invalid or missing admin token',
    });

    const okMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        vehicle_id: 'BUS-001',
        fault_applied: 'delay:+300s',
        vehicle: { vehicle_id: 'BUS-001', hold_remaining_s: 300 },
      }),
    });
    vi.stubGlobal('fetch', okMock);

    const res = await injectFault(
      'BUS-001',
      { kind: 'delay', seconds: 300 },
      'tok-123',
      BASE
    );
    expect(res.ok).toBe(true);
    expect(okMock).toHaveBeenCalledWith(
      `${BASE}/api/v1/vehicles/BUS-001/fault`,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'X-Admin-Token': 'tok-123' }),
      })
    );
  });

  it('calls canonical /api/v1/reset, /api/v1/stops/{id}/arrivals, and /api/v1/kiosk/{id}', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, arrivals: [], departures: [] }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await resetPipeline(undefined, BASE);
    await getStopArrivals('CH-S26-01', BASE);
    await getKioskData('DL-ST-106', BASE);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      `${BASE}/api/v1/reset`,
      expect.objectContaining({ method: 'POST' })
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      `${BASE}/api/v1/stops/CH-S26-01/arrivals`,
      expect.any(Object)
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      `${BASE}/api/v1/kiosk/DL-ST-106`,
      expect.any(Object)
    );
  });

  it('throws typed YaraApiError on non-JSON 503 failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
        json: async () => {
          throw new Error('not json');
        },
      })
    );

    await expect(getSystemHealth(BASE)).rejects.toBeInstanceOf(YaraApiError);
  });

  it('honors AbortSignal cancellation and preserves search pagination metadata', async () => {
    const controller = new AbortController();
    controller.abort(new Error('cancelled-by-reset'));

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.signal?.aborted) {
        return Promise.reject(new Error('Aborted'));
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          routes: [{ route_id: 'R1' }],
          total: 25,
          page: 2,
          limit: 20,
          pages: 2,
          source: 'gtfs_static',
          data_source: 'schedule_interpolated',
        }),
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      injectFault('BUS-001', { kind: 'delay', seconds: 300 }, undefined, BASE, {
        signal: controller.signal,
      })
    ).rejects.toThrow(/Aborted/);

    const paged = await getRoutes(2, 20, '101', BASE);
    expect(paged.total).toBe(25);
    expect(paged.page).toBe(2);
    expect(paged.totalPages).toBe(2);
    expect(fetchMock).toHaveBeenLastCalledWith(
      `${BASE}/api/v1/routes?page=2&limit=20&q=101`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });
});

describe('honest DataSourceBadge display', () => {
  it('labels live GPS, scheduled, simulated, and offline cached distinctly', () => {
    expect(getDataSourceDisplay('live_gtfs_rt', false).label).toBe('LIVE GPS');
    expect(getDataSourceDisplay('schedule_interpolated', false).label).toBe('SCHEDULED');
    expect(getDataSourceDisplay('simulated_kalman', false).label).toBe('KALMAN SIM');
    expect(getDataSourceDisplay('live_gtfs_rt', true).label).toBe('OFFLINE CACHED');
  });
});

describe('snapshot payload validation', () => {
  it('rejects null and partial payloads while accepting a complete TransitSnapshot', () => {
    expect(isValidTransitSnapshot(null)).toBe(false);
    expect(isValidTransitSnapshot(undefined)).toBe(false);
    expect(isValidTransitSnapshot({})).toBe(false);
    expect(isValidTransitSnapshot({ vehicle: null, inbound: {} })).toBe(false);
    expect(isValidTransitSnapshot({ vehicle: {}, inbound: null })).toBe(false);
    expect(
      isValidTransitSnapshot({ vehicle: { block_id: 'block_001' }, inbound: { T_total_sec: 120 } })
    ).toBe(false);

    const completeSnapshot = {
      ts: 1735000000,
      vehicle: {
        vehicle_id: 'BUS-001',
        lat: 13.03267,
        lon: 80.20532,
        leg: 'inbound' as const,
        progress: 0.62,
        source: 'kalman_estimated' as const,
        data_source: 'simulated_kalman' as const,
        trip_id: 'trip_001_ret',
        block_id: 'block_001',
      },
      outbound: {
        T_outbound_sec: 1500,
      },
      inbound: {
        trip_id: 'trip_001_ret',
        T_total_sec: 720,
        T_outbound_sec: 0,
        T_dwell_sec: 120,
        T_inbound_sec: 600,
        occupancy_band: 'SEATS_AVAILABLE' as const,
      },
      meta: {
        eta_mode: 'deterministic_block_eta',
        data_source: 'simulated_kalman' as const,
        hour_of_day: 9,
      },
      event_log: [{ ts: '09:35:12', event: 'Kalman update', delta_sec: 0 }],
    };
    expect(isValidTransitSnapshot(completeSnapshot)).toBe(true);
    expect(isValidTransitSnapshot({ ...completeSnapshot, event_log: [] })).toBe(true);
    expect(
      isValidTransitSnapshot({
        ...completeSnapshot,
        meta: undefined,
        vehicle: { ...completeSnapshot.vehicle, data_source: undefined },
      })
    ).toBe(true);
    expect(isValidTransitSnapshot({ ...completeSnapshot, event_log: [null] })).toBe(false);
    expect(
      isValidTransitSnapshot({
        ...completeSnapshot,
        meta: { ...completeSnapshot.meta, data_source: 'unknown' },
      })
    ).toBe(false);
    expect(
      isValidTransitSnapshot({
        ...completeSnapshot,
        vehicle: { ...completeSnapshot.vehicle, data_source: 'unknown' },
      })
    ).toBe(false);
  });
});

describe('resilient keyless basemap catalog', () => {
  it('defines keyless tile URLs and multiple Leaflet CDN fallbacks', () => {
    expect(DEFAULT_MOBILE_BASEMAP).toBe('carto-voyager');
    expect(MOBILE_BASEMAP_STYLES.length).toBe(4);
    expect(LEAFLET_CDN_SOURCES.length).toBeGreaterThanOrEqual(2);
    for (const style of MOBILE_BASEMAP_STYLES) {
      expect(style.tileUrl).toMatch(/^https:\/\//);
      expect(style.tileUrl).not.toMatch(/api[_-]?key|token=/i);
      expect(style.attribution.length).toBeGreaterThan(5);
    }
    for (const cdn of LEAFLET_CDN_SOURCES) {
      expect(cdn.cssIntegrity).toMatch(/^sha256-/);
      expect(cdn.jsIntegrity).toMatch(/^sha256-/);
    }
    expect(getMobileBasemap('esri-satellite').shortLabel).toBe('Satellite');
  });

  it('cycles through all fallback basemaps without repeats', () => {
    const tried = new Set<MobileBasemapId>(['carto-voyager']);
    const order: MobileBasemapId[] = ['carto-voyager'];
    let current: MobileBasemapId = 'carto-voyager';
    while (true) {
      const next = getNextMobileFallbackBasemap(current, tried);
      if (!next) break;
      tried.add(next);
      order.push(next);
      current = next;
    }
    expect(order).toEqual([...MOBILE_FALLBACK_ORDER]);
  });
});
