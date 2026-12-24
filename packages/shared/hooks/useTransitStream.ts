// packages/shared/hooks/useTransitStream.ts
// Connects to yara-core GET /api/v1/stream with AsyncStorage offline cache and honest degraded status.

import { useState, useEffect, useCallback, useRef } from 'react';
import { Platform } from 'react-native';
import type { DataSource, TransitSnapshot } from '../lib/types';
import {
  API_BASE_URL,
  IS_API_CONFIGURED,
  SSE_RECONNECT_DELAY_MS,
  SSE_MAX_RECONNECT_ATTEMPTS,
} from '../lib/constants';
import { CACHE_KEYS, loadCachedValue, saveCachedValue } from '../lib/offlineCache';

export interface UseTransitStreamResult {
  data: TransitSnapshot | null;
  isConnected: boolean;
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
  const [isOfflineCached, setIsOfflineCached] = useState<boolean>(false);
  const [lastCachedAt, setLastCachedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(
    IS_API_CONFIGURED ? null : 'Set EXPO_PUBLIC_API_URL to connect to yara-core.'
  );
  const [reconnectAttempts, setReconnectAttempts] = useState<number>(0);

  const esRef = useRef<EventSource | NativeEventSourceInstance | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);

  // Hydrate last known snapshot from offline cache immediately
  useEffect(() => {
    let active = true;
    loadCachedValue<TransitSnapshot>(CACHE_KEYS.TRANSIT_SNAPSHOT).then((cached) => {
      if (active && cached) {
        setData((prev) => prev ?? cached.value);
        setLastCachedAt(cached.cachedAt);
        setIsOfflineCached(true);
      }
    });
    return () => {
      active = false;
    };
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
    closeCurrent();

    if (!IS_API_CONFIGURED || !API_BASE_URL) {
      setIsConnected(false);
      setError('Backend URL not configured (EXPO_PUBLIC_API_URL is unset).');
      return;
    }

    const streamUrl = `${API_BASE_URL}/api/v1/stream`;

    const handleSnapshot = (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as TransitSnapshot;
        setData(parsed);
        setIsConnected(true);
        setIsOfflineCached(false);
        setError(null);
        reconnectAttemptsRef.current = 0;
        setReconnectAttempts(0);
        const now = Date.now();
        setLastCachedAt(now);
        void saveCachedValue(CACHE_KEYS.TRANSIT_SNAPSHOT, parsed, now);
      } catch {
        setError('Received malformed telemetry payload from yara-core.');
      }
    };

    const handleConnectionFailure = (errMsg: string) => {
      setIsConnected(false);
      closeCurrent();

      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }

      if (reconnectAttemptsRef.current < SSE_MAX_RECONNECT_ATTEMPTS) {
        reconnectAttemptsRef.current += 1;
        setReconnectAttempts(reconnectAttemptsRef.current);
        setError(`Reconnecting to yara-core (${reconnectAttemptsRef.current}/${SSE_MAX_RECONNECT_ATTEMPTS})...`);
        reconnectTimerRef.current = setTimeout(connectSSE, SSE_RECONNECT_DELAY_MS);
      } else {
        setError(errMsg);
        setIsOfflineCached(true);
      }
    };

    const isWeb = Platform.OS === 'web';
    const hasBrowserEventSource =
      typeof window !== 'undefined' && typeof window.EventSource !== 'undefined';

    try {
      if (isWeb && hasBrowserEventSource) {
        const es = new window.EventSource(streamUrl);
        esRef.current = es;

        es.onopen = () => {
          reconnectAttemptsRef.current = 0;
          setReconnectAttempts(0);
          setIsConnected(true);
          setIsOfflineCached(false);
          setError(null);
        };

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

        es.addEventListener('open', () => {
          reconnectAttemptsRef.current = 0;
          setReconnectAttempts(0);
          setIsConnected(true);
          setIsOfflineCached(false);
          setError(null);
        });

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
  }, [closeCurrent]);

  const reconnect = useCallback(() => {
    reconnectAttemptsRef.current = 0;
    setReconnectAttempts(0);
    setError(null);
    connectSSE();
  }, [connectSSE]);

  useEffect(() => {
    connectSSE();

    return () => {
      closeCurrent();
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    };
  }, [connectSSE, closeCurrent]);

  const dataSource: DataSource =
    data?.meta?.data_source ??
    data?.vehicle?.data_source ??
    (IS_API_CONFIGURED ? 'simulated_kalman' : 'unconfigured');

  return {
    data,
    isConnected,
    isDegraded: !isConnected,
    isConfigured: IS_API_CONFIGURED,
    isOfflineCached,
    isMockFallback: !isConnected && isOfflineCached,
    dataSource,
    lastCachedAt,
    error,
    reconnectAttempts,
    reconnect,
  };
}
