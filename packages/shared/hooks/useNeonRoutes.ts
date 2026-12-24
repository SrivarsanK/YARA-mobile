// packages/shared/hooks/useNeonRoutes.ts
// Consumes canonical /api/v1/routes & /api/v1/stops/* endpoints with honest offline caching.

import { useState, useEffect, useCallback, useRef } from 'react';
import type { NeonRoute, NeonStop, BusArrival } from '../lib/types';
import { IS_API_CONFIGURED } from '../lib/constants';
import {
  getRoutes,
  getRouteStops,
  searchRoutes as apiSearchRoutes,
  searchStops as apiSearchStops,
  getNearbyStops as apiGetNearbyStops,
} from '../services/api';
import { CACHE_KEYS, loadCachedValue, saveCachedValue } from '../lib/offlineCache';

export type NearbyStopItem = NeonStop & { buses?: BusArrival[] };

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

  const stopsCache = useRef<Record<string, NeonStop[]>>({});

  const fetchRoutes = useCallback(async (page: number = 1, limit: number = 50): Promise<void> => {
    setIsLoading(true);
    setError(null);
    try {
      if (!IS_API_CONFIGURED) {
        throw new Error('EXPO_PUBLIC_API_URL is not configured');
      }
      const data = await getRoutes(page, limit);
      setRoutes(data.routes);
      setTotalRoutes(data.total);
      setCurrentPage(data.page);
      setTotalPages(data.totalPages);
      setIsOfflineCached(false);
      if (page === 1) {
        void saveCachedValue(CACHE_KEYS.ROUTES_LIST, data.routes);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch routes';
      setError(message);
      const cached = await loadCachedValue<NeonRoute[]>(CACHE_KEYS.ROUTES_LIST);
      if (cached && cached.value.length > 0) {
        setRoutes(cached.value);
        setTotalRoutes(cached.value.length);
        setIsOfflineCached(true);
      }
    } finally {
      setIsLoading(false);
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
      setNearbyLoading(true);
      try {
        const stops = await apiGetNearbyStops(lat, lon, limit);
        setNearbyStops(stops);
        setError(null);
        void saveCachedValue(CACHE_KEYS.NEARBY_STOPS, stops);
        return stops;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to fetch nearby stops');
        const cached = await loadCachedValue<NearbyStopItem[]>(CACHE_KEYS.NEARBY_STOPS);
        if (cached) {
          setNearbyStops(cached.value);
          return cached.value;
        }
        setNearbyStops([]);
        return [];
      } finally {
        setNearbyLoading(false);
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
    stopsCache: stopsCache.current,
    fetchRoutes,
    fetchStopsForRoute,
    searchRoutes,
    searchStops,
    fetchNearbyStops,
  };
}
