import React, {
  createContext,
  useContext,
  ReactNode,
  useRef,
  useState,
  useCallback,
  useEffect,
} from 'react';
import {
  NeonRoute,
  NeonStop,
  NearbyStopItem,
  NearbyLookupStatus,
  LocationResult,
  useNeonRoutes,
  useLocation,
} from '@yara/shared';
import { useTransit } from './TransitContext';

export interface RoutesContextValue {
  // Core contract
  routes: NeonRoute[];
  totalPages: number;
  fetchRoutes: (page?: number, limit?: number) => Promise<void>;
  searchRoutes: (q: string) => Promise<NeonRoute[]>;
  fetchStopsForRoute: (routeId: string, direction?: number) => Promise<NeonStop[]>;
  searchStops: (q: string) => Promise<NeonStop[]>;
  fetchNearbyStops: (lat: number, lon: number, limit?: number) => Promise<NearbyStopItem[]>;
  nearbyStops: NearbyStopItem[];
  stopsCache: Record<string, NeonStop[]>;

  // Additional helper states
  currentPage: number;
  totalRoutes: number;
  loading: boolean;
  isLoading: boolean;
  loadingRoutes: boolean;
  isOfflineCached: boolean;
  nearbyStatus: NearbyLookupStatus;
  error: string | null;
  searchResults: NeonRoute[];
  stopSearchResults: NeonStop[];
  nearbyLoading: boolean;
  userLocation: LocationResult;
}

const RoutesContext = createContext<RoutesContextValue | null>(null);

interface RoutesProviderProps {
  children: ReactNode;
}

export const RoutesProvider: React.FC<RoutesProviderProps> = ({ children }) => {
  const neon = useNeonRoutes();
  const location = useLocation();
  const { isConnected } = useTransit();

  // Manage accumulated paginated routes
  const [accumulatedRoutes, setAccumulatedRoutes] = useState<NeonRoute[]>([]);
  const stopsCache = useRef<Record<string, NeonStop[]>>({});
  // Only records a location AFTER a confirmed live nearby-stops lookup succeeds
  const succeededLocationRef = useRef<string | null>(null);
  const inFlightLocationRef = useRef<string | null>(null);

  // Sync accumulated routes with neon.routes on page changes
  useEffect(() => {
    if (neon.currentPage === 1) {
      setAccumulatedRoutes(neon.routes);
    } else if (neon.routes.length > 0) {
      setAccumulatedRoutes((prev) => {
        const existingIds = new Set(prev.map((r) => r.route_id));
        const newRoutes = neon.routes.filter((r) => !existingIds.has(r.route_id));
        return [...prev, ...newRoutes];
      });
    }
  }, [neon.routes, neon.currentPage]);

  // Commit succeededLocationRef only when the live nearby lookup succeeds
  useEffect(() => {
    if (neon.nearbyStatus === 'success' && inFlightLocationRef.current) {
      succeededLocationRef.current = inFlightLocationRef.current;
      inFlightLocationRef.current = null;
    } else if (neon.nearbyStatus === 'error' || neon.nearbyStatus === 'cached') {
      inFlightLocationRef.current = null;
    }
  }, [neon.nearbyStatus]);

  // GPS auto-fetch nearby stops once coordinates arrive, and retry automatically on reconnect if prior lookup failed
  useEffect(() => {
    if (location.lat !== null && location.lon !== null) {
      const locKey = `${location.lat.toFixed(4)},${location.lon.toFixed(4)}`;
      if (succeededLocationRef.current !== locKey && inFlightLocationRef.current !== locKey) {
        inFlightLocationRef.current = locKey;
        void neon.fetchNearbyStops(location.lat, location.lon);
      }
    }
  }, [location.lat, location.lon, isConnected, neon.fetchNearbyStops]);

  const fetchRoutes = useCallback(
    async (page: number = 1, limit: number = 50): Promise<void> => {
      await neon.fetchRoutes(page, limit);
    },
    [neon.fetchRoutes]
  );

  const searchRoutes = useCallback(
    async (q: string): Promise<NeonRoute[]> => {
      return await neon.searchRoutes(q);
    },
    [neon.searchRoutes]
  );

  const fetchStopsForRoute = useCallback(
    async (routeId: string, direction?: number): Promise<NeonStop[]> => {
      const cacheKey = direction !== undefined ? `${routeId}-d${direction}` : routeId;
      if (stopsCache.current[cacheKey] && stopsCache.current[cacheKey].length > 0) {
        return stopsCache.current[cacheKey];
      }
      const stops = await neon.fetchStopsForRoute(routeId, direction);
      if (stops && stops.length > 0) {
        stopsCache.current[cacheKey] = stops;
      }
      return stops;
    },
    [neon.fetchStopsForRoute]
  );

  const searchStops = useCallback(
    async (q: string): Promise<NeonStop[]> => {
      return await neon.searchStops(q);
    },
    [neon.searchStops]
  );

  const fetchNearbyStops = useCallback(
    async (lat: number, lon: number, limit: number = 5): Promise<NearbyStopItem[]> => {
      return await neon.fetchNearbyStops(lat, lon, limit);
    },
    [neon.fetchNearbyStops]
  );

  const value: RoutesContextValue = {
    routes: accumulatedRoutes.length > 0 ? accumulatedRoutes : neon.routes,
    totalPages: neon.totalPages,
    fetchRoutes,
    searchRoutes,
    fetchStopsForRoute,
    searchStops,
    fetchNearbyStops,
    nearbyStops: neon.nearbyStops,
    stopsCache: stopsCache.current,

    currentPage: neon.currentPage,
    totalRoutes: neon.totalRoutes,
    loading: neon.isLoading,
    isLoading: neon.isLoading,
    loadingRoutes: neon.isLoading,
    isOfflineCached: neon.isOfflineCached,
    nearbyStatus: neon.nearbyStatus,
    error: neon.error,
    searchResults: neon.searchResults,
    stopSearchResults: neon.stopSearchResults,
    nearbyLoading: neon.nearbyLoading,
    userLocation: location,
  };

  return <RoutesContext.Provider value={value}>{children}</RoutesContext.Provider>;
};

export const useRoutesContext = (): RoutesContextValue => {
  const context = useContext(RoutesContext);
  if (!context) {
    throw new Error('useRoutesContext must be used within a RoutesProvider');
  }
  return context;
};

export const useRoutes = useRoutesContext;
