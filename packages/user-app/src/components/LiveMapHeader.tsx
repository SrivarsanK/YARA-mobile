// packages/user-app/src/components/LiveMapHeader.tsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { MapPin, ChevronDown, Search, Mic } from 'lucide-react-native';
import type { AgencyPreset } from '@yara/shared/lib/agencies';
import type { DataSource } from '@yara/shared/lib/types';
import { DataSourceBadge } from '@yara/shared/components/DataSourceBadge';
import { YaraAnimatedLogo } from './YaraAnimatedLogo';

interface LiveMapHeaderProps {
  selectedAgency: AgencyPreset;
  isConnected: boolean;
  isOfflineCached?: boolean;
  isMockFallback?: boolean;
  dataSource?: DataSource;
  reconnectAttempts?: number;
  error?: string | null;
  onOpenAgencySelector: () => void;
  onSearchPress?: () => void;
  routeCode?: string;
  legStateText?: string;
  userLocationActive?: boolean;
}

export const LiveMapHeader: React.FC<LiveMapHeaderProps> = ({
  selectedAgency,
  isConnected,
  isOfflineCached = false,
  isMockFallback = false,
  dataSource = 'schedule_interpolated',
  onOpenAgencySelector,
  onSearchPress,
}) => {
  const effectiveSource: DataSource =
    selectedAgency.city.toLowerCase().includes('delhi')
      ? dataSource
      : isConnected
      ? 'schedule_interpolated'
      : dataSource;

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.logoWrapper}>
          <YaraAnimatedLogo width={110} height={36} animate={true} />
        </View>

        <View style={styles.rightActions}>
          <DataSourceBadge
            dataSource={effectiveSource}
            isOfflineCached={!isConnected && (isOfflineCached || isMockFallback)}
          />

          <TouchableOpacity
            activeOpacity={0.7}
            style={styles.agencyButton}
            onPress={onOpenAgencySelector}
          >
            <MapPin size={12} color="#F7A501" />
            <Text style={styles.agencyCity}>{selectedAgency.city}</Text>
            <ChevronDown size={12} color="#64748B" />
          </TouchableOpacity>
        </View>
      </View>

      <TouchableOpacity
        activeOpacity={0.8}
        style={styles.searchBar}
        onPress={onSearchPress}
      >
        <Search size={16} color="#94A3B8" />
        <Text style={styles.searchPlaceholder} numberOfLines={1}>
          Search bus number, stop or destination...
        </Text>
        <Mic size={16} color="#94A3B8" />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
    zIndex: 20,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoWrapper: {
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  agencyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  agencyCity: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '500',
  },
});
