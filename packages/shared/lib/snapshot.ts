// packages/shared/lib/snapshot.ts
// Runtime validator for canonical yara-core TransitSnapshot payloads.

import type { TransitSnapshot } from './types';

export function isValidTransitSnapshot(value: unknown): value is TransitSnapshot {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    obj.vehicle !== null &&
    typeof obj.vehicle === 'object' &&
    obj.inbound !== null &&
    typeof obj.inbound === 'object'
  );
}
