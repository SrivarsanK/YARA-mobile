// packages/shared/lib/types.ts
// 100% aligned with crates/yara-core canonical /api/v1/* JSON contract.

export type DataSource =
  | 'live_gtfs_rt'
  | 'schedule_interpolated'
  | 'simulated_kalman'
  | 'unconfigured';

export type OccupancyBand =
  | 'SEATS_AVAILABLE'
  | 'MODERATE'
  | 'STANDING_ROOM'
  | 'VERY_CROWDED';

export type BusLeg = 'outbound' | 'dwell' | 'inbound';
export type ETAMode = 'deterministic_block_eta' | 'ml' | 'calculative' | 'offline';
export type GNSSSource = 'gnss' | 'kalman_estimated';
export type LegState = 'EN_ROUTE' | 'DWELL' | 'HOLD';

export interface EventLogEntry {
  ts: string;
  event: string;
  T_total_before_sec?: number;
  T_total_after_sec?: number;
  delta_sec: number;
}

// SSE payload from GET /api/v1/stream and GET /api/v1/eta
export interface TransitSnapshot {
  ts: number;
  vehicle: {
    vehicle_id?: string;
    lat: number;
    lon: number;
    leg: BusLeg;
    progress: number;
    source: GNSSSource;
    data_source?: DataSource;
    trip_id: string;
    block_id: string;
    speed_kmh?: number;
    bearing_deg?: number;
    gnss_valid?: boolean;
  };
  outbound: {
    T_outbound_sec: number;
    route_duration_sec?: number;
  };
  inbound: {
    trip_id: string;
    T_total_sec: number;
    T_outbound_sec: number;
    T_dwell_sec: number;
    T_inbound_sec: number;
    occupancy_band: OccupancyBand;
    route_duration_sec?: number;
    is_delayed?: boolean;
    delay_accumulated_sec?: number;
  };
  meta?: {
    eta_mode: ETAMode | string;
    data_source: DataSource;
    hour_of_day: number;
  };
  event_log: EventLogEntry[];
}

// REST payloads from /api/v1/routes and /api/v1/stops/*
export interface NeonRoute {
  route_id: string;
  route_short_name: string;
  route_long_name: string;
  route_type: number;
  agency_id?: string | number;
  city?: string;
  canonical_code?: string;
  origin?: string;
  destination?: string;
  route_color?: string;
  route_text_color?: string;
  direction_id: number;
  stop_count: number;
  duration_sec: number;
  fare_inr?: number;
  data_source?: DataSource;
}

export interface NeonStop {
  stop_id: string;
  stop_name: string;
  stop_lat: number;
  stop_lon: number;
  city?: string;
  stop_sequence?: number;
  arrival_time?: string;
  distance_km?: number;
  distance_m?: number;
  walk_min?: number;
}

export interface BusArrival {
  route_id: string;
  route_code: string;
  route_name: string;
  destination?: string;
  vehicle_id: string;
  eta_seconds: number;
  eta_min?: number;
  eta_clock?: string;
  occupancy_band: OccupancyBand;
  direction: 'outbound' | 'inbound' | string;
  data_source?: DataSource;
  is_live_gps?: boolean;
  status?: string;
}

export interface StopArrivalsResponse {
  stop: NeonStop;
  data_source: DataSource;
  arrivals: BusArrival[];
  total: number;
  generated_at: string;
}

export interface KioskResponse {
  stop: NeonStop;
  agency: string;
  platform: string;
  data_source: DataSource;
  is_live_gps: boolean;
  primary_snapshot: TransitSnapshot;
  departures: BusArrival[];
  event_log: EventLogEntry[];
  server_time_iso: string;
}

// Canonical fault injection payloads for POST /api/v1/vehicles/{id}/fault
export interface DelayRequest {
  seconds: number;
}
export interface DropoutRequest {
  duration_s: number;
}
export interface CrowdSpikeRequest {
  band: OccupancyBand | string;
  duration_s: number;
}

export type FaultRequest =
  | { kind: 'delay'; seconds: number }
  | { kind: 'gnss_dropout'; duration_s: number }
  | { kind: 'crowd_spike'; band: OccupancyBand | string; duration_s: number }
  | { kind: 'reset' };

export interface FaultResponse {
  ok: boolean;
  vehicle_id: string;
  fault_applied: string;
  vehicle: VehicleTelemetry;
  snapshot: TransitSnapshot;
}

// Unified vehicle telemetry from GET /api/v1/vehicles
export interface VehicleTelemetry {
  vehicle_id: string;
  vehicle_label?: string;
  license_plate?: string;
  block_id: string;
  trip_id: string;
  route_id: string;
  route_code?: string;
  route_name?: string;
  city?: string;
  agency?: string;
  provider?: string;
  direction: 'outbound' | 'inbound' | string;
  direction_id?: number;
  leg?: BusLeg;
  leg_state: LegState;
  timestamp: string;
  ts?: number;
  lat: number;
  lon: number;
  raw_lat?: number;
  raw_lon?: number;
  bearing_deg: number;
  speed_kmh: number;
  distance_covered_m: number;
  leg_total_distance_m: number;
  progress?: number;
  percent_leg_complete: number;
  eta_leg_end_s: number | null;
  dwell_remaining_s: number | null;
  hold_remaining_s: number;
  schedule_deviation_s: number;
  gnss_fix: boolean;
  gnss_valid?: boolean;
  gnss_dropout_remaining_s: number;
  source?: GNSSSource;
  data_source?: DataSource;
  is_live_gps?: boolean;
  occupancy_band: OccupancyBand | string;
  crowd_spike_active: boolean;
  next_stop_id?: string;
  next_stop_name?: string;
  eta_next_stop_sec?: number;
  eta_next_stop_min?: number;
}

export interface VehiclesListResponse {
  city: string;
  data_source: DataSource;
  is_live_gps: boolean;
  total: number;
  vehicles: VehicleTelemetry[];
}

export interface RoutesResponse {
  routes: NeonRoute[];
  total: number;
  page: number;
  limit: number;
  pages: number;
  source?: string;
  data_source?: DataSource;
}

export interface SystemHealth {
  status: string;
  service: string;
  version: string;
  uptime_sec: number;
  vehicle_count: number;
  block_count: number;
  subsystems: {
    simulator: { status: string; vehicles: number };
    kalman: { status: string; tracked_vehicles: number };
    eta_engine: { status: string; mode: string };
    delhi_otd: {
      status: string;
      configured: boolean;
      data_source: DataSource;
      vehicles: number;
      feed_timestamp: number;
      error: string | null;
    };
    chennai_gtfs: {
      status: string;
      data_source: DataSource;
      is_live_gps: boolean;
      routes: number;
      stops: number;
    };
    database: { status: string; provider: string };
  };
}

export interface BlockSummary {
  block_id: string;
  legs: Array<{
    trip_id: string;
    route_id: string;
    direction: string;
    total_distance_m: number;
    dwell_s: number;
  }>;
}
