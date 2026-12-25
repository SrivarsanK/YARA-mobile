// packages/shared/lib/offlineCache.ts
// Persistent offline snapshot cache backed by AsyncStorage (native) / localStorage (web) / memory fallback.

export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface CachedEntry<T> {
  value: T;
  cachedAt: number;
}

const memoryStore = new Map<string, string>();

const memoryAdapter: StorageAdapter = {
  async getItem(key) {
    return memoryStore.get(key) ?? null;
  },
  async setItem(key, value) {
    memoryStore.set(key, value);
  },
  async removeItem(key) {
    memoryStore.delete(key);
  },
};

export function createBrowserStorageAdapter(
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): StorageAdapter {
  const localMemory = new Map<string, string>();

  return {
    async getItem(key) {
      if (localMemory.has(key)) {
        return localMemory.get(key) ?? null;
      }
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    async setItem(key, value) {
      try {
        storage.setItem(key, value);
        localMemory.delete(key);
      } catch {
        localMemory.set(key, value);
      }
    },
    async removeItem(key) {
      localMemory.delete(key);
      try {
        storage.removeItem(key);
      } catch {
        // ignore storage errors on removal
      }
    },
  };
}

function resolveDefaultAdapter(): StorageAdapter {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    return createBrowserStorageAdapter(window.localStorage);
  }

  try {
    // Dynamic require avoids bundler failure in Node/Vitest when native AsyncStorage is absent
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-async-storage/async-storage');
    const asyncStorage = mod?.default ?? mod;
    if (asyncStorage && typeof asyncStorage.getItem === 'function') {
      return asyncStorage as StorageAdapter;
    }
  } catch {
    // fallback to memory adapter
  }

  return memoryAdapter;
}

let activeAdapter: StorageAdapter | null = null;

function getAdapter(): StorageAdapter {
  if (!activeAdapter) {
    activeAdapter = resolveDefaultAdapter();
  }
  return activeAdapter;
}

export function setCacheStorageAdapter(adapter: StorageAdapter | null): void {
  activeAdapter = adapter;
}

export const CACHE_KEYS = {
  TRANSIT_SNAPSHOT: 'yara:v1:last_snapshot',
  ROUTES_LIST: 'yara:v1:routes_list',
  NEARBY_STOPS: 'yara:v1:nearby_stops',
} as const;

/** Scope a cache key to a specific backend deployment URL so switching targets never hydrates stale data. */
export function scopedCacheKey(baseKey: string, apiBaseUrl: string): string {
  const trimmed = apiBaseUrl.trim();
  if (!trimmed) {
    return `${baseKey}:unconfigured`;
  }
  try {
    const parsed = new URL(trimmed);
    const originNormalized = `${parsed.protocol.toLowerCase()}//${parsed.host.toLowerCase()}`;
    const pathPreserved = parsed.pathname.replace(/\/+$/, '');
    return `${baseKey}:${originNormalized}${pathPreserved}${parsed.search}`;
  } catch {
    return `${baseKey}:${trimmed.replace(/\/+$/, '')}`;
  }
}

export async function saveCachedValue<T>(key: string, value: T, now: number = Date.now()): Promise<void> {
  const entry: CachedEntry<T> = { value, cachedAt: now };
  try {
    await getAdapter().setItem(key, JSON.stringify(entry));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadCachedValue<T>(key: string): Promise<CachedEntry<T> | null> {
  try {
    const raw = await getAdapter().getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry<T>;
    if (!parsed || typeof parsed.cachedAt !== 'number' || !('value' in parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearCachedValue(key: string): Promise<void> {
  try {
    await getAdapter().removeItem(key);
  } catch {
    // ignore
  }
}
