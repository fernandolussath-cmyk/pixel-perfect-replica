# Bazar do Bié — Transport Realtime

Standalone Node.js service for authenticated driver GPS ingestion and passenger ride tracking. It does not use Lovable packages, Lovable Cloud APIs, Google Maps, or Lovable-managed runtime services.

## Runtime dependencies

For a fully independent deployment, `SUPABASE_URL` and `DATABASE_URL` must point to a separately provisioned Supabase/PostgreSQL project, not the current Lovable Cloud endpoint. The existing application still uses the current backend until its users, auth identities, storage and database records are migrated.

- Node.js 22+
- PostgreSQL connection to the Bazar database containing `public.mototaxi_drivers` and `public.mototaxi_ride_requests`
- Supabase Auth only as the existing identity provider. The service validates access tokens against the Auth `/user` endpoint; it does not use Supabase Edge Functions or Supabase Realtime.
- OpenStreetMap-compatible routing through the configurable OSRM endpoint.

## Database

Apply `supabase/migrations/20261209130000_mototaxi_live_tracking.sql` to the same PostgreSQL database used by the transport module. The service uses a server-only database connection and the migration denies direct access to the live-location table for browser roles.

## Environment

Copy `.env.example` to `.env` and configure:

- `DATABASE_URL`: server-side PostgreSQL connection string. Use a dedicated database role with access to the transport tables; never expose this value to the browser.
- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`: used only to validate existing user sessions.
- `WS_TICKET_SECRET`: random secret of at least 32 bytes. Rotate by restarting all service instances; existing tickets expire in 60 seconds.
- `CORS_ORIGINS`: comma-separated trusted site origins.
- `OSRM_BASE_URL`: routing service base URL.

## Run

```sh
npm install
npm run check
npm start
```

Expose the service over HTTPS/WSS behind a reverse proxy and set `VITE_TRANSPORT_REALTIME_URL` in the website build environment to its public HTTPS origin. The website must never receive `DATABASE_URL` or `WS_TICKET_SECRET`.

## API

- `GET /health`
- `POST /v1/drivers/location` — bearer-authenticated driver GPS update.
- `POST /v1/rides/:rideId/ticket` — creates a 60-second, ride-scoped WebSocket ticket. A passenger may supply the existing passenger trip token; an authenticated participant may use a bearer session.
- `GET /v1/rides/:rideId/location?ticket=...` — reads the latest position using a short-lived ticket.
- `GET /v1/rides/:rideId/live?ticket=...` — WebSocket stream. The same URL is used for WebSocket upgrades.

## Operational notes

Browser GPS is transmitted while the driver's page is active and the device grants location permission. A browser/PWA cannot guarantee continuous background GPS on Android when the operating system suspends the browser. A native Android client is required for reliable background tracking.

The public OSRM demo endpoint is suitable only for limited pilot testing and has no production SLA. For sustained traffic, operate a dedicated OSRM instance or contract a routing provider. OpenStreetMap tile and data attribution must remain visible in the map UI.
