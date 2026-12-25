# YARA Mobile (`@yara/shared` + Commuter & Operator Expo Monorepo)

Expo / React Native TypeScript monorepo powering the **Yara Transit Platform** commuter app (`packages/user-app`), operator control console (`packages/admin-app`), and shared API/SSE/offline-cache library (`packages/shared`).

Companion unified Rust backend: [`SrivarsanK/SIH-inthack-2026`](https://github.com/SrivarsanK/SIH-inthack-2026) (`yara-core`)

## Monorepo Structure

```text
YARA-mobile/
├── packages/
│   ├── shared/      # Canonical /api/v1 REST & SSE client, offline cache, UI badges/banners
│   ├── user-app/    # Commuter app + app-local eas.json
│   └── admin-app/   # Operator console + app-local eas.json
└── .github/workflows/ci.yml
```

## Key Production Guarantees

- **Strict Env Resolution (`packages/shared/lib/constants.ts`)**: `EXPO_PUBLIC_API_URL` is always checked first on both native and web (no hardcoded private LAN IPs). When unset, the app displays a visible configuration banner rather than failing silently.
- **Canonical `yara-core` `/api/v1/*` Contract**: All REST and SSE calls target one unified backend (`/health`, `/api/v1/vehicles`, `/api/v1/vehicles/{id}/fault`, `/api/v1/reset`, `/api/v1/stream`, `/api/v1/routes`, `/api/v1/stops/{id}/arrivals`, `/api/v1/kiosk/{stop_id}`).
- **Honest Provenance & Offline Cache**: Every view distinguishes `LIVE GPS` (`live_gtfs_rt`) from `SCHEDULED` (`schedule_interpolated`), `KALMAN SIM` (`simulated_kalman`), and `OFFLINE CACHED` (persisted via AsyncStorage / localStorage with cached timestamp).
- **Zero Fake Toasts**: Fault injection and reset operations propagate real HTTP/network errors in red alert banners instead of displaying false success messages.

## Quick Start

```bash
cp .env.example packages/user-app/.env.local
# Edit EXPO_PUBLIC_API_URL to point at your running yara-core instance
npm ci
npm run typecheck
npm run lint
npm test
npm run user-app
```

## EAS Build Profiles

Each app maintains its own `eas.json` beside its app manifest (`packages/user-app/eas.json` and `packages/admin-app/eas.json`). Run each build from the repository root inside a subshell (or return to the repo root between builds):

```bash
# Commuter app (runs in subshell from repo root)
(cd packages/user-app && eas build --profile preview --platform android)

# Operator app (independent subshell from repo root)
(cd packages/admin-app && eas build --profile preview --platform android)
```

- `development`: Development client pointing at local `yara-core` (`http://localhost:8080`).
- `preview`: Internal Android APK (`buildType: apk`).
- `production`: Auto-incrementing store bundle (`buildType: app-bundle`).
