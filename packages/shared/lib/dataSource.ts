// packages/shared/lib/dataSource.ts
// Pure TypeScript provenance badge display mapping (shared by RN UI and Node unit tests).

import type { DataSource } from './types';

export interface DataSourceDisplay {
  label: string;
  bg: string;
  border: string;
  text: string;
  dot: string;
}

export function getDataSourceDisplay(
  dataSource: DataSource,
  isOfflineCached: boolean = false
): DataSourceDisplay {
  if (isOfflineCached) {
    return {
      label: 'OFFLINE CACHED',
      bg: '#FEF2F2',
      border: '#FECACA',
      text: '#991B1B',
      dot: '#DC2626',
    };
  }
  switch (dataSource) {
    case 'live_gtfs_rt':
      return {
        label: 'LIVE GPS',
        bg: '#ECFDF5',
        border: '#A7F3D0',
        text: '#065F46',
        dot: '#10B981',
      };
    case 'schedule_interpolated':
      return {
        label: 'SCHEDULED',
        bg: '#FFFBEB',
        border: '#FDE68A',
        text: '#92400E',
        dot: '#F59E0B',
      };
    case 'simulated_kalman':
      return {
        label: 'KALMAN SIM',
        bg: '#EFF6FF',
        border: '#BFDBFE',
        text: '#1E40AF',
        dot: '#3B82F6',
      };
    case 'unconfigured':
      return {
        label: 'UNCONFIGURED',
        bg: '#F1F5F9',
        border: '#CBD5E1',
        text: '#475569',
        dot: '#64748B',
      };
  }
}
