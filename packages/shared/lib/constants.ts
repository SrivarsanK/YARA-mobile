// packages/shared/lib/constants.ts
// Single source of truth for Yara backend URLs & transit domain constants.
// Always prioritizes EXPO_PUBLIC_API_URL before any browser fallback; never hardcodes LAN IPs.

export interface ApiUrlResolution {
  baseUrl: string;
  configured: boolean;
  source: 'env' | 'same_origin' | 'unconfigured';
}

export function resolveApiUrl(
  envApiUrl: string | undefined = process.env.EXPO_PUBLIC_API_URL,
  browserLocation?: { origin?: string; protocol?: string; hostname?: string; port?: string }
): ApiUrlResolution {
  const fromEnv = envApiUrl?.trim().replace(/\/+$/, '');
  if (fromEnv) {
    return { baseUrl: fromEnv, configured: true, source: 'env' };
  }

  const loc =
    browserLocation ??
    (typeof window !== 'undefined' && window.location
      ? {
          origin: window.location.origin,
          protocol: window.location.protocol,
          hostname: window.location.hostname,
          port: window.location.port,
        }
      : undefined);

  if (loc?.hostname && (loc.hostname === 'localhost' || loc.hostname === '127.0.0.1')) {
    const protocol = loc.protocol || 'http:';
    return {
      baseUrl: `${protocol}//${loc.hostname}:8080`,
      configured: true,
      source: 'same_origin',
    };
  }

  return { baseUrl: '', configured: false, source: 'unconfigured' };
}

const resolvedApi = resolveApiUrl();

/** Canonical yara-core backend base URL (unified REST, SSE, GTFS-RT, and fault control). */
export const API_BASE_URL: string = resolvedApi.baseUrl;
export const SIM_BASE_URL: string = resolvedApi.baseUrl;
export const IS_API_CONFIGURED: boolean = resolvedApi.configured;
export const API_URL_SOURCE = resolvedApi.source;
/** Optional operator admin token supplied via env for protected yara-core deployments (never hardcoded). */
export const DEFAULT_ADMIN_TOKEN: string | undefined =
  process.env.EXPO_PUBLIC_ADMIN_TOKEN?.trim() || undefined;

export function apiUrl(path: string, baseUrl: string = API_BASE_URL): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  if (!baseUrl) {
    throw new Error(
      'Backend API URL is not configured. Set EXPO_PUBLIC_API_URL to your yara-core deployment.'
    );
  }
  return `${baseUrl.replace(/\/+$/, '')}${normalized}`;
}

// Transit constants (matching crates/yara-core/src/domain/eta.rs)
export const BLOCK_ID = 'block_001';
export const BUS_CAPACITY = 40;
export const BUS_MAX_CAPACITY = 55;
export const OUTBOUND_TOTAL_SEC = 1500;
export const INBOUND_TOTAL_SEC = 1500;
export const DWELL_BASELINE_SEC = 300;
export const DWELL_RECOVERY_FACTOR = 0.3;
export const DWELL_MINIMUM_SEC = 60;
export const BAND_MODERATE_RATIO = 1.2;

// SSE reconnect configuration
export const SSE_RECONNECT_DELAY_MS = 3000;
export const SSE_MAX_RECONNECT_ATTEMPTS = 5;
