// packages/user-app/src/components/Map/Map.web.tsx
import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import type { MapViewProps } from './types';
import { S26_CORRIDOR_STOPS } from '@yara/shared/lib/agencies';
import {
  DEFAULT_MOBILE_BASEMAP,
  LEAFLET_CDN_SOURCES,
  MOBILE_BASEMAP_STYLES,
  getMobileBasemap,
  getNextMobileFallbackBasemap,
  type MobileBasemapId,
} from '@yara/shared/lib/basemaps';

const CDN_REQUEST_TIMEOUT_MS = 5000;

function hasValidCoords(lat?: number, lon?: number): boolean {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    typeof lon === 'number' &&
    Number.isFinite(lon)
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadStylesheetFromUrl(id: string, url: string, integrity: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLLinkElement | null;
    if (existing?.dataset.loaded === 'true') {
      resolve();
      return;
    }
    if (existing) {
      existing.remove();
    }
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = url;
    link.integrity = integrity;
    link.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (ok: boolean, err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      link.onload = null;
      link.onerror = null;
      if (ok) {
        link.dataset.loaded = 'true';
        resolve();
      } else {
        link.remove();
        reject(err);
      }
    };
    const timer = setTimeout(
      () => finish(false, new Error(`Timed out loading Leaflet stylesheet from ${url}`)),
      CDN_REQUEST_TIMEOUT_MS
    );
    link.onload = () => finish(true);
    link.onerror = () => finish(false, new Error(`Failed to load Leaflet stylesheet from ${url}`));
    document.head.appendChild(link);
  });
}

function loadScriptFromUrl(url: string, integrity: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.integrity = integrity;
    script.crossOrigin = 'anonymous';
    script.async = true;
    let settled = false;
    const finish = (ok: boolean, err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      if (ok) {
        resolve();
      } else {
        script.remove();
        reject(err);
      }
    };
    const timer = setTimeout(
      () => finish(false, new Error(`Timed out loading Leaflet script from ${url}`)),
      CDN_REQUEST_TIMEOUT_MS
    );
    script.onload = () => finish(true);
    script.onerror = () => finish(false, new Error(`Failed to load Leaflet script from ${url}`));
    document.head.appendChild(script);
  });
}

let leafletPromise: Promise<any> | null = null;
let leafletCssLoaded = false;

async function ensureLeafletStylesheet(): Promise<void> {
  if (leafletCssLoaded) return;
  let lastError: unknown = null;
  for (const cdn of LEAFLET_CDN_SOURCES) {
    if (leafletCssLoaded) return;
    try {
      await loadStylesheetFromUrl(`leaflet-css-${cdn.id}`, cdn.css, cdn.cssIntegrity);
      leafletCssLoaded = true;
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error('Unable to load Leaflet stylesheet from any CDN');
}

async function ensureLeafletScript(): Promise<any> {
  if ((window as any).L) return (window as any).L;
  let lastError: unknown = null;
  for (const cdn of LEAFLET_CDN_SOURCES) {
    if ((window as any).L) return (window as any).L;
    try {
      await loadScriptFromUrl(cdn.js, cdn.jsIntegrity);
      if ((window as any).L) {
        return (window as any).L;
      }
      lastError = new Error(`Leaflet global missing after loading ${cdn.js}`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError ?? new Error('Unable to load Leaflet script from any CDN');
}

function loadLeafletWithFallback(): Promise<any> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if ((window as any).L && leafletCssLoaded) return Promise.resolve((window as any).L);
  if (leafletPromise) return leafletPromise;

  leafletPromise = (async () => {
    const [cssResult, scriptResult] = await Promise.allSettled([
      ensureLeafletStylesheet(),
      ensureLeafletScript(),
    ]);
    if (cssResult.status === 'fulfilled' && scriptResult.status === 'fulfilled') {
      return scriptResult.value;
    }
    leafletPromise = null;
    throw cssResult.status === 'rejected'
      ? cssResult.reason
      : (scriptResult as PromiseRejectedResult).reason;
  })();

  return leafletPromise;
}

export const Map: React.FC<MapViewProps> = ({
  vehicleLat,
  vehicleLon,
  routeCode = 'S26',
  stops = S26_CORRIDOR_STOPS,
  userLat,
  userLon,
  onSelectStop,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<any>(null);
  const mapInstanceRef = useRef<any>(null);
  const tileLayerRef = useRef<any>(null);
  const overlayGroupRef = useRef<any>(null);
  const busMarkerRef = useRef<any>(null);
  const userMarkerRef = useRef<any>(null);
  const triedStylesRef = useRef<Set<MobileBasemapId>>(new Set());
  const tileErrorCountRef = useRef<number>(0);
  const appliedStyleRef = useRef<MobileBasemapId | null>(null);
  const centeredOnUserRef = useRef<boolean>(false);
  const bootstrapInFlightRef = useRef<boolean>(false);
  const onSelectStopRef = useRef(onSelectStop);
  onSelectStopRef.current = onSelectStop;
  const [basemapId, setBasemapId] = useState<MobileBasemapId>(DEFAULT_MOBILE_BASEMAP);
  const [mapReady, setMapReady] = useState<boolean>(false);
  const [fallbackLabel, setFallbackLabel] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bootstrapAttempt, setBootstrapAttempt] = useState<number>(0);

  const latestPosRef = useRef({ vehicleLat, vehicleLon, userLat, userLon });
  latestPosRef.current = { vehicleLat, vehicleLon, userLat, userLon };
  const latestStopsRef = useRef(stops);
  latestStopsRef.current = stops;
  const latestBasemapRef = useRef(basemapId);
  latestBasemapRef.current = basemapId;

  const attachTileLayer = (L: any, map: any, id: MobileBasemapId) => {
    if (tileLayerRef.current) {
      try {
        map.removeLayer(tileLayerRef.current);
      } catch {
        // Ignore already removed layer
      }
    }
    const cfg = getMobileBasemap(id);
    const layer = L.tileLayer(cfg.tileUrl, {
      maxZoom: cfg.maxZoom,
      attribution: cfg.attribution,
      ...(cfg.subdomains ? { subdomains: cfg.subdomains } : {}),
    }).addTo(map);

    tileErrorCountRef.current = 0;
    layer.on('tileload', () => {
      if (tileLayerRef.current !== layer) return;
      tileErrorCountRef.current = 0;
    });
    layer.on('tileerror', () => {
      if (tileLayerRef.current !== layer) return;
      tileErrorCountRef.current += 1;
      if (tileErrorCountRef.current >= 3) {
        triedStylesRef.current.add(id);
        const next = getNextMobileFallbackBasemap(id, triedStylesRef.current);
        if (next) {
          setFallbackLabel(`Auto-fallback: ${getMobileBasemap(next).shortLabel}`);
          setBasemapId(next);
        }
      }
    });

    tileLayerRef.current = layer;
    appliedStyleRef.current = id;
  };

  // Initialize Leaflet map ONCE per mount (or on explicit retry after failure)
  useEffect(() => {
    if (typeof window === 'undefined' || !mapContainerRef.current) return;
    let cancelled = false;
    bootstrapInFlightRef.current = true;

    const init = async () => {
      setLoadError(null);
      try {
        const L = await loadLeafletWithFallback();
        if (cancelled || !mapContainerRef.current || !L) return;

        leafletRef.current = L;
        const {
          userLat: curUserLat,
          userLon: curUserLon,
          vehicleLat: curVehicleLat,
          vehicleLon: curVehicleLon,
        } = latestPosRef.current;
        const curStops = latestStopsRef.current;
        const hasUserLoc = hasValidCoords(curUserLat, curUserLon);
        centeredOnUserRef.current = hasUserLoc;
        const centerLat =
          (hasUserLoc ? curUserLat : undefined) ??
          curVehicleLat ??
          curStops[0]?.lat ??
          13.0302;
        const centerLon =
          (hasUserLoc ? curUserLon : undefined) ??
          curVehicleLon ??
          curStops[0]?.lon ??
          80.1806;

        const map = L.map(mapContainerRef.current, {
          center: [centerLat, centerLon],
          zoom: 14,
          zoomControl: false,
          attributionControl: false,
        });
        map.once('dragstart', () => {
          centeredOnUserRef.current = false;
        });

        attachTileLayer(L, map, latestBasemapRef.current);
        overlayGroupRef.current = L.layerGroup().addTo(map);
        mapInstanceRef.current = map;
        setMapReady(true);
      } catch (err) {
        console.warn('Leaflet map initialization error:', err);
        if (!cancelled) {
          setLoadError('Map assets unavailable. Check connection and retry.');
        }
      } finally {
        bootstrapInFlightRef.current = false;
      }
    };

    init();

    return () => {
      cancelled = true;
      bootstrapInFlightRef.current = false;
      centeredOnUserRef.current = false;
      setMapReady(false);
      busMarkerRef.current = null;
      userMarkerRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
      appliedStyleRef.current = null;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
    // Initialize once per mount, or when retrying a failed bootstrap
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bootstrapAttempt]);

  // Swap tile layer in-place when basemapId changes
  useEffect(() => {
    if (!mapReady || !leafletRef.current || !mapInstanceRef.current) return;
    if (appliedStyleRef.current === basemapId) return;
    attachTileLayer(leafletRef.current, mapInstanceRef.current, basemapId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemapId, mapReady]);

  // Update route polylines and numbered stop markers in-place
  useEffect(() => {
    if (!mapReady || !leafletRef.current || !mapInstanceRef.current || !overlayGroupRef.current) {
      return;
    }
    const L = leafletRef.current;
    const map = mapInstanceRef.current;
    const group = overlayGroupRef.current;
    group.clearLayers();
    busMarkerRef.current = null;
    userMarkerRef.current = null;

    const latLons = stops.map((s) => [s.lat, s.lon] as [number, number]);
    if (latLons.length > 1) {
      L.polyline(latLons, {
        color: '#f7a501',
        weight: 10,
        opacity: 0.35,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);

      L.polyline(latLons, {
        color: '#0284c7',
        weight: 5,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(group);
    }

    stops.forEach((s, idx) => {
      const isStart = idx === 0;
      const isEnd = idx === stops.length - 1;
      const bgColor = isStart ? '#16a34a' : isEnd ? '#dc2626' : '#ffffff';
      const textColor = isStart || isEnd ? '#ffffff' : '#0284c7';

      const stopIcon = L.divIcon({
        className: '',
        html: `
          <div style="
            width: 24px;
            height: 24px;
            border-radius: 50%;
            background: ${bgColor};
            border: 2px solid ${isStart || isEnd ? '#ffffff' : '#0284c7'};
            box-shadow: 0 2px 6px rgba(0,0,0,0.15);
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 800;
            font-size: 10px;
            color: ${textColor};
            cursor: pointer;
            user-select: none;
          ">
            ${idx + 1}
          </div>
        `,
        iconSize: [24, 24],
        iconAnchor: [12, 12],
      });

      const marker = L.marker([s.lat, s.lon], { icon: stopIcon }).addTo(group);
      marker.bindTooltip(escapeHtml(s.name), { direction: 'top', offset: [0, -12] });
      marker.on('click', () => onSelectStopRef.current?.(s));
    });

    const {
      vehicleLat: curVehLat,
      vehicleLon: curVehLon,
      userLat: curUserLat,
      userLon: curUserLon,
    } = latestPosRef.current;

    if (hasValidCoords(curUserLat, curUserLon)) {
      const userIcon = L.divIcon({
        className: '',
        html: `
          <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
            <div style="width:20px;height:20px;border-radius:50%;background:#10b981;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(16,185,129,0.4);"></div>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      userMarkerRef.current = L.marker([curUserLat, curUserLon], {
        icon: userIcon,
        zIndexOffset: 800,
      }).addTo(group);
    }

    const vLat = curVehLat || stops[0]?.lat || 13.0302;
    const vLon = curVehLon || stops[0]?.lon || 80.1806;
    const safeCode = escapeHtml(routeCode);

    const busIcon = L.divIcon({
      className: '',
      html: `
        <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
          <div style="position:relative;width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg, #f7a501, #ea580c);border:3px solid #ffffff;box-shadow:0 4px 12px rgba(247,165,1,0.4);display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:900;font-size:12px;">
            B
          </div>
          <div style="position:absolute;top:-18px;background:#0f172a;border:1px solid #f7a501;color:#ffffff;padding:1px 6px;border-radius:10px;font-size:9px;font-weight:900;letter-spacing:0.4px;white-space:nowrap;">
            ${safeCode}
          </div>
        </div>
      `,
      iconSize: [44, 44],
      iconAnchor: [22, 22],
    });

    busMarkerRef.current = L.marker([vLat, vLon], {
      icon: busIcon,
      zIndexOffset: 1000,
    }).addTo(group);

    if (latLons.length > 0) {
      centeredOnUserRef.current = false;
      map.fitBounds(L.latLngBounds(latLons), { padding: [40, 40] });
    }
  }, [mapReady, stops, routeCode]);

  // Smooth marker position updates
  useEffect(() => {
    if (busMarkerRef.current && vehicleLat && vehicleLon) {
      busMarkerRef.current.setLatLng([vehicleLat, vehicleLon]);
    }
  }, [vehicleLat, vehicleLon]);

  useEffect(() => {
    if (!mapReady) return;
    if (!hasValidCoords(userLat, userLon)) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      if (centeredOnUserRef.current && mapInstanceRef.current) {
        centeredOnUserRef.current = false;
        const curStops = latestStopsRef.current;
        if (curStops.length > 0 && leafletRef.current) {
          const latLons = curStops.map((s) => [s.lat, s.lon] as [number, number]);
          mapInstanceRef.current.fitBounds(leafletRef.current.latLngBounds(latLons), {
            padding: [40, 40],
          });
        } else {
          const { vehicleLat: vLat, vehicleLon: vLon } = latestPosRef.current;
          mapInstanceRef.current.setView([vLat ?? 13.0302, vLon ?? 80.1806], 14);
        }
      }
      return;
    }
    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng([userLat, userLon]);
    } else if (leafletRef.current && overlayGroupRef.current) {
      const L = leafletRef.current;
      const userIcon = L.divIcon({
        className: '',
        html: `
          <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
            <div style="width:20px;height:20px;border-radius:50%;background:#10b981;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(16,185,129,0.4);"></div>
          </div>
        `,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      userMarkerRef.current = L.marker([userLat, userLon], {
        icon: userIcon,
        zIndexOffset: 800,
      }).addTo(overlayGroupRef.current);
    }
  }, [mapReady, userLat, userLon]);

  const activeBasemap = getMobileBasemap(basemapId);

  const handleRetryBootstrap = () => {
    if (mapInstanceRef.current || bootstrapInFlightRef.current) return;
    setBootstrapAttempt((attempt) => attempt + 1);
  };

  const handleSelectStyle = (id: MobileBasemapId) => {
    triedStylesRef.current.clear();
    setFallbackLabel(null);
    if (!mapInstanceRef.current && !bootstrapInFlightRef.current) {
      setBasemapId(id);
      setBootstrapAttempt((attempt) => attempt + 1);
      return;
    }
    if (id === basemapId && leafletRef.current && mapInstanceRef.current) {
      attachTileLayer(leafletRef.current, mapInstanceRef.current, id);
      return;
    }
    setBasemapId(id);
  };

  return (
    <View style={styles.container}>
      <div
        ref={mapContainerRef}
        style={{
          width: '100%',
          height: '100%',
          minHeight: '260px',
          borderRadius: '16px',
          overflow: 'hidden',
          backgroundColor: '#f6f4eb',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: 8,
          zIndex: 900,
          display: 'flex',
          gap: 4,
          flexWrap: 'wrap',
          background: 'rgba(255,255,255,0.92)',
          padding: 4,
          borderRadius: 10,
          border: '1px solid #e2e8f0',
          boxShadow: '0 2px 8px rgba(15,23,42,0.12)',
        }}
      >
        {MOBILE_BASEMAP_STYLES.map((style) => {
          const active = style.id === basemapId;
          return (
            <button
              key={style.id}
              type="button"
              onClick={() => handleSelectStyle(style.id)}
              style={{
                border: 'none',
                borderRadius: 7,
                padding: '3px 7px',
                fontSize: 10,
                fontWeight: 800,
                cursor: 'pointer',
                background: active ? '#f7a501' : 'transparent',
                color: active ? '#0f172a' : '#475569',
              }}
            >
              {style.shortLabel}
            </button>
          );
        })}
        {fallbackLabel && (
          <span
            style={{
              fontSize: 9,
              fontWeight: 700,
              color: '#92400e',
              padding: '3px 5px',
            }}
          >
            {fallbackLabel}
          </span>
        )}
      </div>
      {loadError && !mapReady && (
        <div
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 850,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: 16,
            background: 'rgba(246,244,235,0.94)',
            textAlign: 'center',
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>{loadError}</span>
          <button
            type="button"
            onClick={handleRetryBootstrap}
            style={{
              border: 'none',
              borderRadius: 8,
              padding: '8px 14px',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
              background: '#f7a501',
              color: '#0f172a',
            }}
          >
            Retry Map
          </button>
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          bottom: 6,
          left: 8,
          zIndex: 900,
          background: 'rgba(255,255,255,0.88)',
          color: '#334155',
          padding: '2px 7px',
          borderRadius: 6,
          fontSize: 10,
          fontWeight: 600,
          pointerEvents: 'none',
        }}
      >
        {activeBasemap.attribution}
      </div>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    minHeight: 260,
    backgroundColor: '#F6F4EB',
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
});
