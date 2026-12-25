// Keyless multi-provider basemap catalog and fallback chain for YARA-mobile.

export type MobileBasemapId =
  | 'carto-voyager'
  | 'osm-standard'
  | 'carto-dark'
  | 'esri-satellite';

export interface MobileBasemapStyle {
  id: MobileBasemapId;
  label: string;
  shortLabel: string;
  tileUrl: string;
  subdomains?: string;
  maxZoom: number;
  attribution: string;
}

export const MOBILE_BASEMAP_STYLES: readonly MobileBasemapStyle[] = [
  {
    id: 'carto-voyager',
    label: 'Carto Voyager',
    shortLabel: 'Voyager',
    tileUrl: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    subdomains: 'abcd',
    maxZoom: 19,
    attribution: 'OpenStreetMap contributors, CARTO',
  },
  {
    id: 'osm-standard',
    label: 'OpenStreetMap Standard',
    shortLabel: 'OSM',
    tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    maxZoom: 19,
    attribution: 'OpenStreetMap contributors',
  },
  {
    id: 'carto-dark',
    label: 'Carto Dark',
    shortLabel: 'Dark',
    tileUrl: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    subdomains: 'abcd',
    maxZoom: 19,
    attribution: 'OpenStreetMap contributors, CARTO',
  },
  {
    id: 'esri-satellite',
    label: 'Esri Satellite',
    shortLabel: 'Satellite',
    tileUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    maxZoom: 18,
    attribution: 'Tiles Esri World Imagery',
  },
] as const;

export const DEFAULT_MOBILE_BASEMAP: MobileBasemapId = 'carto-voyager';

export const MOBILE_FALLBACK_ORDER: readonly MobileBasemapId[] = [
  'carto-voyager',
  'osm-standard',
  'esri-satellite',
  'carto-dark',
];

export interface LeafletCdnSource {
  id: string;
  css: string;
  cssIntegrity: string;
  js: string;
  jsIntegrity: string;
}

export const LEAFLET_CDN_SOURCES: readonly LeafletCdnSource[] = [
  {
    id: 'unpkg',
    css: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    cssIntegrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=',
    js: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
    jsIntegrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=',
  },
  {
    id: 'jsdelivr',
    css: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
    cssIntegrity: 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=',
    js: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
    jsIntegrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=',
  },
];

export function getMobileBasemap(id: MobileBasemapId): MobileBasemapStyle {
  return MOBILE_BASEMAP_STYLES.find((b) => b.id === id) ?? MOBILE_BASEMAP_STYLES[0];
}

export function getNextMobileFallbackBasemap(
  currentId: MobileBasemapId,
  triedIds: ReadonlySet<MobileBasemapId>
): MobileBasemapId | null {
  for (const candidate of MOBILE_FALLBACK_ORDER) {
    if (candidate !== currentId && !triedIds.has(candidate)) {
      return candidate;
    }
  }
  return null;
}
