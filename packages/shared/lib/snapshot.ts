// packages/shared/lib/snapshot.ts
// Strict runtime validator for canonical yara-core TransitSnapshot payloads.

import type { TransitSnapshot } from './types';

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

export function isValidTransitSnapshot(value: unknown): value is TransitSnapshot {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const obj = value as Record<string, unknown>;
  if (!isFiniteNumber(obj.ts) || !Array.isArray(obj.event_log)) {
    return false;
  }

  if (!obj.vehicle || typeof obj.vehicle !== 'object') {
    return false;
  }
  const vehicle = obj.vehicle as Record<string, unknown>;
  if (
    !isFiniteNumber(vehicle.lat) ||
    !isFiniteNumber(vehicle.lon) ||
    !isFiniteNumber(vehicle.progress) ||
    !isNonEmptyString(vehicle.leg) ||
    !isNonEmptyString(vehicle.source) ||
    !isNonEmptyString(vehicle.trip_id) ||
    !isNonEmptyString(vehicle.block_id)
  ) {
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
    !isNonEmptyString(inbound.occupancy_band)
  ) {
    return false;
  }

  return true;
}
