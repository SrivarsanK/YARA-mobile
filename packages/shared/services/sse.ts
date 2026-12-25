// packages/shared/services/sse.ts
// Canonical /api/v1/stream SSE connection manager with honest connection state reporting.

import type { TransitSnapshot } from '../lib/types';
import {
  API_BASE_URL,
  IS_API_CONFIGURED,
  SSE_MAX_RECONNECT_ATTEMPTS,
  SSE_RECONNECT_DELAY_MS,
} from '../lib/constants';

type Listener = (data: TransitSnapshot) => void;
type ErrorListener = (error: string) => void;

export class SSEManager {
  private es: EventSource | null = null;
  private listeners: Set<Listener> = new Set();
  private errorListeners: Set<ErrorListener> = new Set();
  private attempts = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private url: string;

  constructor(url = IS_API_CONFIGURED ? `${API_BASE_URL}/api/v1/stream` : '') {
    this.url = url;
  }

  subscribe(listener: Listener, onError?: ErrorListener): () => void {
    this.listeners.add(listener);
    if (onError) this.errorListeners.add(onError);
    if (this.listeners.size === 1) this.connect();
    return () => {
      this.listeners.delete(listener);
      if (onError) this.errorListeners.delete(onError);
      if (this.listeners.size === 0) this.disconnect();
    };
  }

  private connect() {
    this.disconnect();
    if (!this.url) {
      this.notifyError('EXPO_PUBLIC_API_URL is not configured');
      return;
    }

    try {
      this.es = new EventSource(this.url);
      this.es.onopen = () => {
        this.attempts = 0;
      };
      this.es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as TransitSnapshot;
          this.notify(data);
        } catch {
          this.notifyError('Malformed SSE snapshot received from yara-core');
        }
      };
      this.es.onerror = () => this.scheduleReconnect();
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    this.disconnect();
    if (this.attempts < SSE_MAX_RECONNECT_ATTEMPTS) {
      this.attempts += 1;
      this.timer = setTimeout(() => this.connect(), SSE_RECONNECT_DELAY_MS);
    } else {
      this.notifyError('Unable to reach yara-core /api/v1/stream after reconnect retries');
    }
  }

  private notify(data: TransitSnapshot) {
    this.listeners.forEach((l) => l(data));
  }

  private notifyError(message: string) {
    this.errorListeners.forEach((l) => l(message));
  }

  private disconnect() {
    this.es?.close();
    this.es = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

export const sseManager = new SSEManager();
