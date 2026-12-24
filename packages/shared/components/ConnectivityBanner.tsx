// packages/shared/components/ConnectivityBanner.tsx
// Honest degraded-connectivity / unconfigured backend / offline-cache banner.

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';

export interface ConnectivityBannerProps {
  isConnected: boolean;
  isConfigured: boolean;
  isOfflineCached?: boolean;
  lastCachedAt?: number | null;
  error?: string | null;
  onRetry?: () => void;
}

export const ConnectivityBanner: React.FC<ConnectivityBannerProps> = ({
  isConnected,
  isConfigured,
  isOfflineCached = false,
  lastCachedAt,
  error,
  onRetry,
}) => {
  if (isConnected && isConfigured && !error && !isOfflineCached) {
    return null;
  }

  const cachedLabel = lastCachedAt
    ? ` (cached ${new Date(lastCachedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`
    : '';

  const message = !isConfigured
    ? 'Backend URL not configured. Set EXPO_PUBLIC_API_URL to your yara-core server.'
    : isConnected && error
    ? error
    : isConnected && isOfflineCached
    ? `Reconnected to yara-core: displaying cached snapshot${cachedLabel} until fresh telemetry arrives.`
    : isOfflineCached
    ? `Offline mode: displaying last cached transit snapshot${cachedLabel}.`
    : error || 'Degraded connectivity: reconnecting to yara-core...';

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        !isConfigured ? styles.bannerCritical : styles.bannerWarning,
      ]}
    >
      <Text style={[styles.text, !isConfigured ? styles.textCritical : styles.textWarning]}>
        {message}
      </Text>
      {onRetry && isConfigured && (
        <TouchableOpacity onPress={onRetry} style={styles.retryBtn} activeOpacity={0.8}>
          <Text style={styles.retryText}>Retry</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: 1,
  },
  bannerWarning: {
    backgroundColor: '#FFFBEB',
    borderBottomColor: '#FDE68A',
  },
  bannerCritical: {
    backgroundColor: '#FEF2F2',
    borderBottomColor: '#FECACA',
  },
  text: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 16,
  },
  textWarning: {
    color: '#92400E',
  },
  textCritical: {
    color: '#991B1B',
  },
  retryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#0F172A',
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
});
