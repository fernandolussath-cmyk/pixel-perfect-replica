# Bazar do Bié

Marketplace and transport platform for Angola, built with TanStack Start, React, TypeScript, Tailwind CSS and PostgreSQL-backed services.

## Development

Requirements: Node.js 22+ and Bun.

```sh
bun install
bun run dev
```

Configure the public Supabase project values used by the existing application:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server only; never expose it to browser code)

## Independent transport tracking

**Migration status:** the current application environment still points to the existing Lovable Cloud Auth/database endpoint. The new tracking service is a standalone codebase, but zero-Lovable production operation requires moving Auth and PostgreSQL to an independent project, migrating existing users and data, and changing the application environment variables. This repository change does not perform that data migration.

The transport GPS and live ride tracking service is a separate Node.js application under `services/transport-realtime`. It does not use a website-builder runtime, Google Maps, Supabase Realtime, or platform-specific build plugins.

The service uses:
- PostgreSQL direct connection for driver and ride records.
- Existing Supabase Auth as the identity provider for current Bazar accounts.
- A dedicated WebSocket channel with 60-second ride-scoped tickets.
- OpenStreetMap tiles and configurable OSRM routing for ETA.

Apply `supabase/migrations/20261209130000_mototaxi_live_tracking.sql` to the PostgreSQL database that contains the existing transport tables.

Set `VITE_TRANSPORT_REALTIME_URL` in the website build environment to the HTTPS origin of the deployed tracking service.

Configure the service environment using `services/transport-realtime/.env.example`:

- `DATABASE_URL`
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `WS_TICKET_SECRET` (at least 32 random bytes)
- `CORS_ORIGINS`
- `OSRM_BASE_URL` (optional)
- `WHATSAPP_APP_SECRET` and `WHATSAPP_WEBHOOK_VERIFY_TOKEN` for the direct Meta WhatsApp webhook endpoint.

Run the service:

```sh
cd services/transport-realtime
npm install
npm run check
npm start
```

The service must be exposed over HTTPS/WSS. Keep database credentials and the ticket-signing secret on the server only.

Browser/PWA geolocation works while the driver's page remains active and the operating system allows location access. Android may suspend background browser activity; continuous background tracking requires a native Android application. The public OSRM demo endpoint is for limited pilot use only and has no production SLA.

## Build and verification

```sh
bun install --frozen-lockfile
bun test
bun run build
```

The GitHub Actions workflow `.github/workflows/transport-independent-validation.yml` validates the transport service and application build.
