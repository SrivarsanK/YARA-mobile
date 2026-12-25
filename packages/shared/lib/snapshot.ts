// packages/shared/lib/snapshot.ts
// Strict runtime validator for canonical yara-core TransitSnapshot payloads.

import type { BusLeg, DataSource, GNSSSource, OccupancyBand, TransitSnapshot } from './types';

const VALID_DATA_SOURCES: ReadonlySet<string> = new Set<DataSource>([
  'live_gtfs_rt',
  'schedule_interpolated',
  'simulated_kalman',
  'unconfigured',
]);

const VALID_BUS_LEGS: ReadonlySet<string> = new Set<BusLeg>(['outbound', 'dwell', 'inbound']);
const VALID_GNSS_SOURCES: ReadonlySet<string> = new Set<GNSSSource>(['gnss', 'kalman_estimated']);
const VALID_OCCUPANCY_BANDS: ReadonlySet<string> = new Set<OccupancyBand>([
  'SEATS_AVAILABLE',
  'MODERATE',
  'STANDING_ROOM',
  'VERY_CROWDED',
]);

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

function isValidDataSource(v: unknown): v is DataSource {
  return typeof v === 'string' && VALID_DATA_SOURCES.has(v);
}

function isValidEventLogEntry(entry: unknown): boolean {
  if (!entry || typeof entry !== 'object') {
    return false;
  }
  const e = entry as Record<string, unknown>;
  if (!isNonEmptyString(e.ts) || !isNonEmptyString(e.event) || !isFiniteNumber(e.delta_sec)) {
    return false;
  }
  if (e.T_total_before_sec !== undefined && !isFiniteNumber(e.T_total_before_sec)) {
    return false;
  }
  if (e.T_total_after_sec !== undefined && !isFiniteNumber(e.T_total_after_sec)) {
    return false;
  }
  return true;
}

export function isValidTransitSnapshot(value: unknown): value is TransitSnapshot {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const obj = value as Record<string, unknown>;
  if (!isFiniteNumber(obj.ts) || !Array.isArray(obj.event_log)) {
    return false;
  }
  for (const entry of obj.event_log) {
    if (!isValidEventLogEntry(entry)) {
      return false;
    }
  }

  if (!obj.vehicle || typeof obj.vehicle !== 'object') {
    return false;
  }
  const vehicle = obj.vehicle as Record<string, unknown>;
  if (
    !isFiniteNumber(vehicle.lat) ||
    !isFiniteNumber(vehicle.lon) ||
    !isFiniteNumber(vehicle.progress) ||
    typeof vehicle.leg !== 'string' ||
    !VALID_BUS_LEGS.has(vehicle.leg) ||
    typeof vehicle.source !== 'string' ||
    !VALID_GNSS_SOURCES.has(vehicle.source) ||
    !isNonEmptyString(vehicle.trip_id) ||
    !isNonEmptyString(vehicle.block_id)
  ) {
    return false;
  }
  if (vehicle.data_source !== undefined && !isValidDataSource(vehicle.data_source)) {
    return false;
  }

  if (!obj.outbound || typeof obj.outbound !== 'object') {
    return false;
  }
  const outbound = obj.outbound as Record<string, unknown>;
  if (!isFiniteNumber(outbound.T_outbound_sec)) {
    return false;
  }

  if (!obj.inbound || typeof obj.inbound !== 'object') {
    return false;
  }
  const inbound = obj.inbound as Record<string, unknown>;
  if (
    !isNonEmptyString(inbound.trip_id) ||
    !isFiniteNumber(inbound.T_total_sec) ||
    !isFiniteNumber(inbound.T_outbound_sec) ||
    !isFiniteNumber(inbound.T_dwell_sec) ||
    !isFiniteNumber(inbound.T_inbound_sec) ||
    typeof inbound.occupancy_band !== 'string' ||
    !VALID_OCCUPANCY_BANDS.has(inbound.occupancy_band)
  ) {
    return false;
  }

  if (obj.meta !== undefined) {
    if (!obj.meta || typeof obj.meta !== 'object') {
      return false;
    }
    const meta = obj.meta as Record<string, unknown>;
    if (meta.data_source !== undefined && !isValidDataSource(meta.data_source)) {
      return false;
    }
  }

  return true;
}
