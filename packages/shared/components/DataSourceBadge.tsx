// packages/shared/components/DataSourceBadge.tsx
// Explicit live vs scheduled vs simulated vs offline-cached provenance indicator.

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { DataSource } from '../lib/types';
import { getDataSourceDisplay } from '../lib/dataSource';

export { getDataSourceDisplay } from '../lib/dataSource';

export interface DataSourceBadgeProps {
  dataSource: DataSource;
  isOfflineCached?: boolean;
}

export const DataSourceBadge: React.FC<DataSourceBadgeProps> = ({
  dataSource,
  isOfflineCached = false,
}) => {
  const cfg = getDataSourceDisplay(dataSource, isOfflineCached);
  return (
    <View style={[styles.badge, { backgroundColor: cfg.bg, borderColor: cfg.border }]}>
      <View style={[styles.dot, { backgroundColor: cfg.dot }]} />
      <Text style={[styles.label, { color: cfg.text }]}>{cfg.label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    borderWidth: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
