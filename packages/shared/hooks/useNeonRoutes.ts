// packages/shared/hooks/useNeonRoutes.ts
// Consumes canonical /api/v1/routes & /api/v1/stops/* endpoints with location-scoped offline caching.

import { useState, useEffect, useCallback, useRef } from 'react';
import type { NeonRoute, NeonStop, BusArrival } from '../lib/types';
import { API_BASE_URL, IS_API_CONFIGURED } from '../lib/constants';
import {
  getRoutes,
  getRouteStops,
  searchRoutes as apiSearchRoutes,
  searchStops as apiSearchStops,
  getNearbyStops as apiGetNearbyStops,
} from '../services/api';
import {
  CACHE_KEYS,
  clearCachedValue,
  loadCachedValue,
  saveCachedValue,
  scopedCacheKey,
} from '../lib/offlineCache';

const NEARBY_CACHE_TTL_MS = 15 * 60 * 1000;

export type NearbyStopItem = NeonStop & { buses?: BusArrival[] };

export interface CachedRoutesPage {
  routes: NeonRoute[];
  total: number;
  page: number;
  totalPages: number;
}

export interface CachedNearbyEntry {
  latKey: string;
  lonKey: string;
  limit: number;
  stops: NearbyStopItem[];
}

export function nearbyLocationKey(lat: number, lon: number): { latKey: string; lonKey: string } {
  return {
    latKey: lat.toFixed(3),
    lonKey: lon.toFixed(3),
  };
}

export type NearbyLookupStatus = 'idle' | 'loading' | 'success' | 'cached' | 'error';

export interface NearbyLookupOutcome {
  requestId: number;
  locKey: string;
  status: 'success' | 'cached' | 'error';
}

export interface UseNeonRoutesResult {
  routes: NeonRoute[];
  totalRoutes: number;
  currentPage: number;
  totalPages: number;
  isLoading: boolean;
  loading: boolean;
  isOfflineCached: boolean;
  error: string | null;
  searchResults: NeonRoute[];
  stopSearchResults: NeonStop[];
  nearbyStops: NearbyStopItem[];
  nearbyLoading: boolean;
  nearbyStatus: NearbyLookupStatus;
  lastNearbyOutcome: NearbyLookupOutcome | null;
  stopsCache: Record<string, NeonStop[]>;
  fetchRoutes: (page?: number, limit?: number) => Promise<void>;
  fetchStopsForRoute: (routeId: string, direction?: number) => Promise<NeonStop[]>;
  searchRoutes: (query: string) => Promise<NeonRoute[]>;
  searchStops: (query: string) => Promise<NeonStop[]>;
  fetchNearbyStops: (lat: number, lon: number, limit?: number) => Promise<NearbyStopItem[]>;
}

export function useNeonRoutes(): UseNeonRoutesResult {
  const [routes, setRoutes] = useState<NeonRoute[]>([]);
  const [totalRoutes, setTotalRoutes] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isOfflineCached, setIsOfflineCached] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<NeonRoute[]>([]);
  const [stopSearchResults, setStopSearchResults] = useState<NeonStop[]>([]);
  const [nearbyStops, setNearbyStops] = useState<NearbyStopItem[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyStatus, setNearbyStatus] = useState<NearbyLookupStatus>('idle');
  const [lastNearbyOutcome, setLastNearbyOutcome] = useState<NearbyLookupOutcome | null>(null);

  const stopsCache = useRef<Record<string, NeonStop[]>>({});
  const routesRequestSeqRef = useRef<number>(0);
  const nearbyRequestSeqRef = useRef<number>(0);

  const fetchRoutes = useCallback(async (page: number = 1, limit: number = 50): Promise<void> => {
    const requestId = routesRequestSeqRef.current + 1;
    routesRequestSeqRef.current = requestId;
    setIsLoading(true);
    setError(null);
    try {
      if (!IS_API_CONFIGURED) {
        throw new Error('EXPO_PUBLIC_API_URL is not configured');
      }
      const data = await getRoutes(page, limit);
      if (routesRequestSeqRef.current !== requestId) {
        return;
      }
      setRoutes(data.routes);
      setTotalRoutes(data.total);
      setCurrentPage(data.page);
      setTotalPages(data.totalPages);
      setIsOfflineCached(false);
      if (page === 1) {
        const cachePayload: CachedRoutesPage = {
          routes: data.routes,
          total: data.total,
          page: data.page,
          totalPages: data.totalPages,
        };
        void saveCachedValue(scopedCacheKey(CACHE_KEYS.ROUTES_LIST, API_BASE_URL), cachePayload);
      }
    } catch (err) {
      if (routesRequestSeqRef.current !== requestId) {
        return;
      }
      const message = err instanceof Error ? err.message : 'Failed to fetch routes';
      setError(message);
      // Preserve existing loaded routes & pagination when a later-page fetch fails.
      if (page === 1 && IS_API_CONFIGURED && API_BASE_URL) {
        const cached = await loadCachedValue<CachedRoutesPage | NeonRoute[]>(
          scopedCacheKey(CACHE_KEYS.ROUTES_LIST, API_BASE_URL)
        );
        if (routesRequestSeqRef.current !== requestId) {
          return;
        }
        if (cached) {
          if (Array.isArray(cached.value)) {
            if (cached.value.length > 0) {
              setRoutes(cached.value);
              setTotalRoutes(cached.value.length);
              setCurrentPage(1);
              setTotalPages(1);
              setIsOfflineCached(true);
            }
          } else if (Array.isArray(cached.value.routes) && cached.value.routes.length > 0) {
            setRoutes(cached.value.routes);
            setTotalRoutes(cached.value.total ?? cached.value.routes.length);
            setCurrentPage(cached.value.page ?? 1);
            setTotalPages(cached.value.totalPages ?? 1);
            setIsOfflineCached(true);
          }
        }
      }
    } finally {
      if (routesRequestSeqRef.current === requestId) {
        setIsLoading(false);
      }
    }
  }, []);

  const fetchStopsForRoute = useCallback(
    async (routeId: string, direction?: number): Promise<NeonStop[]> => {
      const cacheKey = direction !== undefined ? `${routeId}-d${direction}` : routeId;
      if (stopsCache.current[cacheKey]) {
        return stopsCache.current[cacheKey];
      }
      try {
        const stops = await getRouteStops(routeId, direction ?? 0);
        stopsCache.current[cacheKey] = stops;
        return stops;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load route stops');
        return [];
      }
    },
    []
  );

  const searchRoutes = useCallback(async (query: string): Promise<NeonRoute[]> => {
    if (!query.trim()) {
      setSearchResults([]);
      return [];
    }
    try {
      const results = await apiSearchRoutes(query);
      setSearchResults(results);
      setError(null);
      return results;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Route search failed');
      setSearchResults([]);
      return [];
    }
  }, []);

  const searchStops = useCallback(async (query: string): Promise<NeonStop[]> => {
    if (!query.trim()) {
      setStopSearchResults([]);
      return [];
    }
    try {
      const results = await apiSearchStops(query);
      setStopSearchResults(results);
      setError(null);
      return results;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stop search failed');
      setStopSearchResults([]);
      return [];
    }
  }, []);

  const fetchNearbyStops = useCallback(
    async (lat: number, lon: number, limit: number = 5): Promise<NearbyStopItem[]> => {
      const requestId = nearbyRequestSeqRef.current + 1;
      nearbyRequestSeqRef.current = requestId;
      const locKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;

      setNearbyLoading(true);
      setNearbyStatus('loading');
      const { latKey, lonKey } = nearbyLocationKey(lat, lon);
      try {
        const stops = await apiGetNearbyStops(lat, lon, limit);
        // Ignore superseded lookups before persisting or updating state
        if (nearbyRequestSeqRef.current !== requestId) {
          return stops;
        }
        const cachePayload: CachedNearbyEntry = { latKey, lonKey, limit, stops };
        void saveCachedValue(scopedCacheKey(CACHE_KEYS.NEARBY_STOPS, API_BASE_URL), cachePayload);
        setNearbyStops(stops);
        setNearbyStatus('success');
        setLastNearbyOutcome({ requestId, locKey, status: 'success' });
        setError(null);
        return stops;
      } catch (err) {
        if (nearbyRequestSeqRef.current !== requestId) {
          return [];
        }
        setError(err instanceof Error ? err.message : 'Failed to fetch nearby stops');
        const nearbyKey =
          IS_API_CONFIGURED && API_BASE_URL
            ? scopedCacheKey(CACHE_KEYS.NEARBY_STOPS, API_BASE_URL)
            : null;
        const cached = nearbyKey ? await loadCachedValue<CachedNearbyEntry>(nearbyKey) : null;
        if (nearbyRequestSeqRef.current !== requestId) {
          return [];
        }
        const isExpired = cached ? Date.now() - cached.cachedAt > NEARBY_CACHE_TTL_MS : false;
        if (isExpired && nearbyKey) {
          void clearCachedValue(nearbyKey);
        }
        if (
          cached &&
          !isExpired &&
          cached.value &&
          !Array.isArray(cached.value) &&
          cached.value.latKey === latKey &&
          cached.value.lonKey === lonKey &&
          cached.value.limit === limit
        ) {
          setNearbyStops(cached.value.stops);
          setNearbyStatus('cached');
          setLastNearbyOutcome({ requestId, locKey, status: 'cached' });
          return cached.value.stops;
        }
        setNearbyStops([]);
        setNearbyStatus('error');
        setLastNearbyOutcome({ requestId, locKey, status: 'error' });
        return [];
      } finally {
        if (nearbyRequestSeqRef.current === requestId) {
          setNearbyLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void fetchRoutes(1, 50);
  }, [fetchRoutes]);

  return {
    routes,
    totalRoutes,
    currentPage,
    totalPages,
    isLoading,
    loading: isLoading,
    isOfflineCached,
    error,
    searchResults,
    stopSearchResults,
    nearbyStops,
    nearbyLoading,
    nearbyStatus,
    lastNearbyOutcome,
    stopsCache: stopsCache.current,
    fetchRoutes,
    fetchStopsForRoute,
    searchRoutes,
    searchStops,
    fetchNearbyStops,
  };
}
