// packages/user-app/src/screens/AdminScreen.tsx
// Operator fault-injection sandbox wired 100% to yara-core /api/v1/* and /health.
// Never swallows HTTP errors or fakes success toasts.

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  ShieldAlert,
  Clock,
  Radio,
  Users,
  Database,
  ArrowLeft,
  RefreshCw,
  RotateCcw,
  Cpu,
  Bus,
  Zap,
  XCircle,
  CheckCircle2,
} from 'lucide-react-native';
import { useTransitContext } from '../context/TransitContext';
import { EventLog } from '@yara/shared/components/EventLog';
import { ConnectivityBanner } from '@yara/shared/components/ConnectivityBanner';
import {
  getSystemHealth,
  injectDelay,
  injectDropout,
  injectCrowdSpike,
  resetPipeline,
} from '@yara/shared/services/api';
import type { SystemHealth } from '@yara/shared/lib/types';

interface ToastState {
  message: string;
  ok: boolean;
}

export const AdminScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const {
    data: transitData,
    isConnected,
    isConfigured,
    isOfflineCached,
    lastCachedAt,
    error: streamError,
    reconnect,
  } = useTransitContext();

  const [selectedVehicle, setSelectedVehicle] = useState('BUS-001');
  const [isInjecting, setIsInjecting] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [healthChecking, setHealthChecking] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);

  const vehicles = ['BUS-001', 'BUS-002', 'BUS-003', 'BUS-004'];

  const showToast = useCallback((message: string, ok: boolean) => {
    setToast({ message, ok });
  }, []);

  const refreshHealth = useCallback(async () => {
    setHealthChecking(true);
    try {
      const res = await getSystemHealth(undefined, { timeoutMs: 5000 });
      setHealth(res);
      setHealthError(null);
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : 'Health check failed');
    } finally {
      setHealthChecking(false);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
  }, [refreshHealth]);

  const handleInjectDelay = async (seconds: number = 300) => {
    setIsInjecting(true);
    try {
      await injectDelay(selectedVehicle, { seconds }, undefined, undefined, { timeoutMs: 6000 });
      showToast(
        `Injected +${Math.round(seconds / 60)} min delay on ${selectedVehicle}`,
        true
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Request failed';
      showToast(`Delay injection failed (${selectedVehicle}): ${msg}`, false);
    } finally {
      setIsInjecting(false);
    }
  };

  const handleInjectDropout = async (duration_s: number = 15) => {
    setIsInjecting(true);
    try {
      await injectDropout(selectedVehicle, { duration_s }, undefined, undefined, { timeoutMs: 6000 });
      showToast(`GNSS dropout (${duration_s}s) active on ${selectedVehicle}`, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Request failed';
      showToast(`GNSS dropout failed (${selectedVehicle}): ${msg}`, false);
    } finally {
      setIsInjecting(false);
    }
  };

  const handleInjectCrowdSpike = async (
    band: string = 'STANDING_ROOM',
    duration_s: number = 30
  ) => {
    setIsInjecting(true);
    try {
      await injectCrowdSpike(selectedVehicle, { band, duration_s }, undefined, undefined, { timeoutMs: 6000 });
      showToast(`Crowd spike (${band}) injected on ${selectedVehicle}`, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Request failed';
      showToast(`Crowd spike failed (${selectedVehicle}): ${msg}`, false);
    } finally {
      setIsInjecting(false);
    }
  };

  const handleReset = async () => {
    setIsInjecting(true);
    try {
      await resetPipeline(undefined, undefined, { timeoutMs: 6000 });
      showToast('Pipeline reset to baseline schedule', true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Reset failed';
      showToast(`Reset failed: ${msg}`, false);
    } finally {
      setIsInjecting(false);
    }
  };

  const simStatusColor = health?.subsystems.simulator.status === 'ok' ? '#16A34A' : '#DC2626';
  const sseStatusColor = isConnected ? '#16A34A' : '#DC2626';
  const dbStatus = health?.subsystems.database.status ?? 'unreachable';
  const dbStatusColor =
    dbStatus === 'connected' ? '#16A34A' : dbStatus === 'disabled' ? '#F59E0B' : '#DC2626';
  const delhiSub = health?.subsystems.delhi_otd;
  const delhiHealthy =
    Boolean(delhiSub?.configured) && delhiSub?.status === 'ok' && !delhiSub?.error;
  const delhiStatus = !delhiSub
    ? 'offline'
    : !delhiSub.configured
    ? 'unconfigured'
    : delhiHealthy
    ? `${delhiSub.vehicles} live`
    : 'degraded';
  const delhiDotColor = !delhiSub
    ? '#DC2626'
    : !delhiSub.configured
    ? '#F59E0B'
    : delhiHealthy
    ? '#16A34A'
    : '#DC2626';

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topHeader}>
        <TouchableOpacity
          style={styles.backBtn}
          activeOpacity={0.7}
          onPress={() => navigation.goBack()}
        >
          <ArrowLeft size={18} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTitleBox}>
          <Text style={styles.headerTitle}>System Control & Fault Injection</Text>
          <Text style={styles.headerSubtitle}>yara-core /api/v1 Operator Sandbox</Text>
        </View>
        <View style={styles.adminBadge}>
          <ShieldAlert size={14} color="#B45309" />
          <Text style={styles.adminBadgeText}>ADMIN</Text>
        </View>
      </View>

      <ConnectivityBanner
        isConnected={isConnected}
        isConfigured={isConfigured}
        isOfflineCached={isOfflineCached}
        lastCachedAt={lastCachedAt}
        error={streamError}
        onRetry={reconnect}
      />

      {toast && (
        <View
          accessibilityRole="alert"
          style={[styles.toast, toast.ok ? styles.toastSuccess : styles.toastError]}
        >
          {toast.ok ? (
            <CheckCircle2 size={14} color="#10B981" />
          ) : (
            <XCircle size={14} color="#FCA5A5" />
          )}
          <Text style={styles.toastText}>{toast.message}</Text>
        </View>
      )}

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}
      >
        {/* Real /health Subsystem Status Strip */}
        <View style={styles.pipelineCard}>
          <View style={styles.pipelineHeaderRow}>
            <View style={styles.pipelineHeader}>
              <Cpu size={16} color="#0F172A" />
              <Text style={styles.pipelineTitle}>Live Subsystem Health (/health)</Text>
            </View>
            <TouchableOpacity
              onPress={() => void refreshHealth()}
              disabled={healthChecking}
              style={styles.refreshBtn}
            >
              {healthChecking ? (
                <ActivityIndicator size="small" color="#0F172A" />
              ) : (
                <RefreshCw size={14} color="#475569" />
              )}
            </TouchableOpacity>
          </View>

          {healthError && (
            <Text style={styles.healthErrorText}>{healthError}</Text>
          )}

          <View style={styles.pipelineGrid}>
            <View style={styles.subsystemPill}>
              <View style={[styles.statusDot, { backgroundColor: simStatusColor }]} />
              <Text style={styles.subsystemText}>
                yara-core ({health ? `${health.vehicle_count} veh` : 'offline'})
              </Text>
            </View>
            <View style={styles.subsystemPill}>
              <View style={[styles.statusDot, { backgroundColor: sseStatusColor }]} />
              <Text style={styles.subsystemText}>
                SSE Stream ({isConnected ? '1Hz live' : 'disconnected'})
              </Text>
            </View>
            <View style={styles.subsystemPill}>
              <View style={[styles.statusDot, { backgroundColor: dbStatusColor }]} />
              <Text style={styles.subsystemText}>Neon DB ({dbStatus})</Text>
            </View>
            <View style={styles.subsystemPill}>
              <View style={[styles.statusDot, { backgroundColor: delhiDotColor }]} />
              <Text style={styles.subsystemText}>Delhi OTD ({delhiStatus})</Text>
            </View>
          </View>
        </View>

        {/* Target Vehicle Selector */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Bus size={16} color="#0284C7" />
            <Text style={styles.sectionTitle}>Target Vehicle</Text>
          </View>
          <View style={styles.vehicleRow}>
            {vehicles.map((v) => {
              const isSelected = v === selectedVehicle;
              return (
                <TouchableOpacity
                  key={v}
                  style={[styles.vehicleChip, isSelected && styles.vehicleChipSelected]}
                  activeOpacity={0.8}
                  onPress={() => setSelectedVehicle(v)}
                >
                  <Text
                    style={[
                      styles.vehicleChipText,
                      isSelected && styles.vehicleChipTextSelected,
                    ]}
                  >
                    {v}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Fault Injection Actions */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Zap size={16} color="#F7A501" />
            <Text style={styles.sectionTitle}>Real-Time Fault Injections</Text>
          </View>

          <TouchableOpacity
            style={styles.injectActionBtnAmber}
            activeOpacity={0.8}
            disabled={isInjecting}
            onPress={() => void handleInjectDelay(300)}
          >
            <View style={styles.actionIconBoxAmber}>
              <Clock size={20} color="#78350F" />
            </View>
            <View style={styles.actionContent}>
              <Text style={styles.actionTitle}>Inject +5 Min Traffic Delay</Text>
              <Text style={styles.actionDesc}>
                POST /api/v1/vehicles/{selectedVehicle}/fault (triggers 30% dwell recovery)
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.injectActionBtnRose}
            activeOpacity={0.8}
            disabled={isInjecting}
            onPress={() => void handleInjectDropout(15)}
          >
            <View style={styles.actionIconBoxRose}>
              <Radio size={20} color="#9F1239" />
            </View>
            <View style={styles.actionContent}>
              <Text style={styles.actionTitle}>Trigger GNSS Signal Dropout (15s)</Text>
              <Text style={styles.actionDesc}>
                Forces cellular fallback so 4D Kalman dead-reckoning holds smooth trajectory
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.injectActionBtnPurple}
            activeOpacity={0.8}
            disabled={isInjecting}
            onPress={() => void handleInjectCrowdSpike('VERY_CROWDED', 30)}
          >
            <View style={styles.actionIconBoxPurple}>
              <Users size={20} color="#581C87" />
            </View>
            <View style={styles.actionContent}>
              <Text style={styles.actionTitle}>Surge Passenger Crowd Spike</Text>
              <Text style={styles.actionDesc}>
                Updates occupancy band to VERY_CROWDED across SSE stream & kiosk board
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.injectActionBtnSlate}
            activeOpacity={0.8}
            disabled={isInjecting}
            onPress={() => void handleReset()}
          >
            <View style={styles.actionIconBoxSlate}>
              <RotateCcw size={20} color="#334155" />
            </View>
            <View style={styles.actionContent}>
              <Text style={styles.actionTitle}>Reset Pipeline Baseline</Text>
              <Text style={styles.actionDesc}>
                POST /api/v1/reset to clear accumulated delays, dropouts, and spikes
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Pre-built Scenarios */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Database size={16} color="#16A34A" />
            <Text style={styles.sectionTitle}>Evaluation Scenarios</Text>
          </View>

          <TouchableOpacity
            style={styles.scenarioItem}
            activeOpacity={0.8}
            disabled={isInjecting}
            onPress={async () => {
              await handleInjectDelay(420);
              await handleInjectCrowdSpike('STANDING_ROOM', 45);
            }}
          >
            <Text style={styles.scenarioTitle}>Scenario A: Peak Hour Corridor Congestion</Text>
            <Text style={styles.scenarioDesc}>
              Injects +7m delay + Standing Room density on {selectedVehicle}.
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.scenarioItem}
            activeOpacity={0.8}
            disabled={isInjecting}
            onPress={() => void handleInjectDropout(25)}
          >
            <Text style={styles.scenarioTitle}>Scenario B: Underpass GPS Blackout (25s)</Text>
            <Text style={styles.scenarioDesc}>
              Verifies 4D Kalman filter stability under prolonged GNSS loss.
            </Text>
          </TouchableOpacity>
        </View>

        {transitData?.event_log && transitData.event_log.length > 0 && (
          <EventLog events={transitData.event_log} maxVisible={5} />
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: 'transparent' },
  scrollView: { flex: 1 },
  contentContainer: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 96, gap: 16 },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    zIndex: 10,
  },
  backBtn: { padding: 6 },
  headerTitleBox: { flex: 1, paddingHorizontal: 8 },
  headerTitle: { fontSize: 14, fontWeight: '900', color: '#0F172A' },
  headerSubtitle: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  adminBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  adminBadgeText: { fontSize: 10, fontWeight: '900', color: '#78350F' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  toastSuccess: { backgroundColor: '#064E3B' },
  toastError: { backgroundColor: '#991B1B' },
  toastText: { fontSize: 12, fontWeight: '700', color: '#F8FAFC', flex: 1 },
  pipelineCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 10,
  },
  pipelineHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pipelineHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pipelineTitle: { fontSize: 12, fontWeight: '800', color: '#0F172A' },
  refreshBtn: { padding: 4 },
  healthErrorText: { fontSize: 11, fontWeight: '700', color: '#B91C1C' },
  pipelineGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  subsystemPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  subsystemText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    gap: 12,
  },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { fontSize: 13, fontWeight: '900', color: '#0F172A' },
  vehicleRow: { flexDirection: 'row', gap: 8 },
  vehicleChip: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  vehicleChipSelected: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  vehicleChipText: { fontSize: 12, fontWeight: '800', color: '#475569' },
  vehicleChipTextSelected: { color: '#FFFFFF' },
  injectActionBtnAmber: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 14,
    padding: 12,
  },
  actionIconBoxAmber: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  injectActionBtnRose: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: '#FECDD3',
    borderRadius: 14,
    padding: 12,
  },
  actionIconBoxRose: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFE4E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  injectActionBtnPurple: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    borderRadius: 14,
    padding: 12,
  },
  actionIconBoxPurple: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  injectActionBtnSlate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    padding: 12,
  },
  actionIconBoxSlate: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionContent: { flex: 1, gap: 2 },
  actionTitle: { fontSize: 12.5, fontWeight: '900', color: '#0F172A' },
  actionDesc: { fontSize: 10.5, fontWeight: '500', color: '#64748B', lineHeight: 15 },
  scenarioItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    gap: 4,
  },
  scenarioTitle: { fontSize: 12, fontWeight: '800', color: '#0F172A' },
  scenarioDesc: { fontSize: 10.5, fontWeight: '500', color: '#64748B' },
});
