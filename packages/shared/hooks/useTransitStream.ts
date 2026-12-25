// packages/shared/hooks/useTransitStream.ts
// Connects to yara-core GET /api/v1/stream with AsyncStorage offline cache and honest degraded status.
// Keeps displayed-snapshot freshness (isOfflineCached) strictly separate from SSE transport open state.

import { useState, useEffect, useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import type { DataSource, TransitSnapshot } from '../lib/types';
import {
  API_BASE_URL,
  IS_API_CONFIGURED,
  SSE_RECONNECT_DELAY_MS,
  SSE_MAX_RECONNECT_ATTEMPTS,
} from '../lib/constants';
import { CACHE_KEYS, loadCachedValue, saveCachedValue, scopedCacheKey } from '../lib/offlineCache';
import { isValidTransitSnapshot } from '../lib/snapshot';

export interface UseTransitStreamResult {
  data: TransitSnapshot | null;
  isConnected: boolean;
  isReconnecting: boolean;
  isDegraded: boolean;
  isConfigured: boolean;
  isOfflineCached: boolean;
  /** @deprecated Prefer isOfflineCached / isDegraded */
  isMockFallback: boolean;
  dataSource: DataSource;
  lastCachedAt: number | null;
  error: string | null;
  reconnectAttempts: number;
  reconnect: () => void;
}

interface NativeEventSourceInstance {
  addEventListener: (event: string, listener: (e: { type?: string; data?: string }) => void) => void;
  removeAllEventListeners?: () => void;
  close?: () => void;
}

type NativeEventSourceCtor = new (url: string) => NativeEventSourceInstance;

function getNativeEventSource(): NativeEventSourceCtor | null {
  if (Platform.OS !== 'web') {
    try {
      // Dynamic require keeps web bundle free of react-native-sse
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const RNSSE = require('react-native-sse');
      return (RNSSE.default || RNSSE) as NativeEventSourceCtor;
    } catch {
      return null;
    }
  }
  return null;
}

export function useTransitStream(): UseTransitStreamResult {
  const [data, setData] = useState<TransitSnapshot | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isReconnecting, setIsReconnecting] = useState<boolean>(IS_API_CONFIGURED);
  const [isOfflineCached, setIsOfflineCached] = useState<boolean>(false);
  const [lastCachedAt, setLastCachedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(
    IS_API_CONFIGURED ? null : 'Set EXPO_PUBLIC_API_URL to connect to yara-core.'
  );
  const [reconnectAttempts, setReconnectAttempts] = useState<number>(0);

  const esRef = useRef<EventSource | NativeEventSourceInstance | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const hasLiveMessageRef = useRef<boolean>(false);
  const hasDataRef = useRef<boolean>(false);

  // Hydrate last known snapshot from offline cache scoped to current backend deployment
  useEffect(() => {
    let active = true;
    if (!IS_API_CONFIGURED || !API_BASE_URL) {
      return () => {
        active = false;
      };
    }
    const cacheKey = scopedCacheKey(CACHE_KEYS.TRANSIT_SNAPSHOT, API_BASE_URL);
    loadCachedValue<TransitSnapshot>(cacheKey).then((cached) => {
      if (active && cached && isValidTransitSnapshot(cached.value) && !hasLiveMessageRef.current) {
        hasDataRef.current = true;
        setData(cached.value);
        setLastCachedAt(cached.cachedAt);
        setIsOfflineCached(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const closeCurrent = useCallback(() => {
    const current = esRef.current;
    if (!current) return;
    if ('removeAllEventListeners' in current && typeof current.removeAllEventListeners === 'function') {
      current.removeAllEventListeners();
    }
    if (typeof current.close === 'function') {
      current.close();
    }
    esRef.current = null;
  }, []);

  const connectSSE = useCallback(() => {
    clearReconnectTimer();
    closeCurrent();

    if (!IS_API_CONFIGURED || !API_BASE_URL) {
      setIsConnected(false);
      setIsReconnecting(false);
      setError('Backend URL not configured (EXPO_PUBLIC_API_URL is unset).');
      return;
    }

    setIsConnected(false);
    setIsReconnecting(true);
    const streamUrl = `${API_BASE_URL}/api/v1/stream`;

    const handleSnapshot = (raw: string) => {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!isValidTransitSnapshot(parsed)) {
          setError('Received malformed telemetry payload from yara-core.');
          return;
        }
        hasLiveMessageRef.current = true;
        hasDataRef.current = true;
        setData(parsed);
        setIsConnected(true);
        setIsReconnecting(false);
        setIsOfflineCached(false);
        setError(null);
        reconnectAttemptsRef.current = 0;
        setReconnectAttempts(0);
        const now = Date.now();
        setLastCachedAt(now);
        void saveCachedValue(scopedCacheKey(CACHE_KEYS.TRANSIT_SNAPSHOT, API_BASE_URL), parsed, now);
      } catch {
        setError('Received malformed telemetry payload from yara-core.');
      }
    };

    const handleStreamOpen = () => {
      reconnectAttemptsRef.current = 0;
      setReconnectAttempts(0);
      setIsConnected(true);
      setIsReconnecting(false);
      setError(null);
      // Do NOT clear isOfflineCached here: only a fresh validated snapshot promotes displayed data to live.
    };

    const handleConnectionFailure = (errMsg: string) => {
      setIsConnected(false);
      closeCurrent();
      clearReconnectTimer();

      // Mark retained non-null snapshot as offline/stale immediately upon disconnect; never mark null data cached.
      if (hasDataRef.current) {
        setIsOfflineCached(true);
      } else {
        setIsOfflineCached(false);
      }

      if (reconnectAttemptsRef.current < SSE_MAX_RECONNECT_ATTEMPTS) {
        reconnectAttemptsRef.current += 1;
        setReconnectAttempts(reconnectAttemptsRef.current);
        setIsReconnecting(true);
        setError(`Reconnecting to yara-core (${reconnectAttemptsRef.current}/${SSE_MAX_RECONNECT_ATTEMPTS})...`);
        reconnectTimerRef.current = setTimeout(connectSSE, SSE_RECONNECT_DELAY_MS);
      } else {
        setIsReconnecting(false);
        setError(errMsg);
      }
    };

    const isWeb = Platform.OS === 'web';
    const hasBrowserEventSource =
      typeof window !== 'undefined' && typeof window.EventSource !== 'undefined';

    try {
      if (isWeb && hasBrowserEventSource) {
        const es = new window.EventSource(streamUrl);
        esRef.current = es;

        es.onopen = handleStreamOpen;

        es.onmessage = (event: MessageEvent) => {
          if (typeof event.data === 'string' && event.data) {
            handleSnapshot(event.data);
          }
        };

        es.onerror = () => {
          handleConnectionFailure('Disconnected from yara-core stream. Showing last cached data if available.');
        };
      } else {
        const NativeEventSource = getNativeEventSource();
        if (!NativeEventSource) {
          handleConnectionFailure('Native SSE transport unavailable on this runtime.');
          return;
        }

        const es = new NativeEventSource(streamUrl);
        esRef.current = es;

        es.addEventListener('open', handleStreamOpen);

        es.addEventListener('message', (event) => {
          if (event.type === 'message' && typeof event.data === 'string' && event.data) {
            handleSnapshot(event.data);
          }
        });

        es.addEventListener('error', () => {
          handleConnectionFailure('Disconnected from yara-core stream. Showing last cached data if available.');
        });
      }
    } catch {
      handleConnectionFailure('Failed to open SSE stream to yara-core.');
    }
  }, [clearReconnectTimer, closeCurrent]);

  const reconnect = useCallback(() => {
    clearReconnectTimer();
    reconnectAttemptsRef.current = 0;
    setReconnectAttempts(0);
    setError(null);
    connectSSE();
  }, [clearReconnectTimer, connectSSE]);

  useEffect(() => {
    connectSSE();

    return () => {
      closeCurrent();
      clearReconnectTimer();
    };
  }, [connectSSE, closeCurrent, clearReconnectTimer]);

  const dataSource: DataSource =
    data?.meta?.data_source ??
    data?.vehicle?.data_source ??
    (IS_API_CONFIGURED ? 'simulated_kalman' : 'unconfigured');

  return {
    data,
    isConnected,
    isReconnecting,
    isDegraded: !isConnected || isOfflineCached || Boolean(error),
    isConfigured: IS_API_CONFIGURED,
    isOfflineCached,
    isMockFallback: isOfflineCached,
    dataSource,
    lastCachedAt,
    error,
    reconnectAttempts,
    reconnect,
  };
}
