import { createClient } from "@supabase/supabase-js";

const TRANSPORT_RPCS = new Set(["set_mototaxi_driver_availability", "respond_mototaxi_fare_proposal", "accept_mototaxi_ride_request"]);

const TRANSPORT_TABLES: Record<string, string> = {
  mototaxi_drivers: "drivers",
  mototaxi_passengers: "passengers",
  mototaxi_ride_requests: "ride_requests",
  mototaxi_ride_reviews: "ride_reviews",
  mototaxi_driver_locations: "driver_locations",
  mototaxi_emergency_alerts: "emergency_alerts",
  mototaxi_trip_duration_alerts: "trip_duration_alerts",
};

/**
 * Keeps the existing Bazar/Lovable client as the safe default backend.
 * Until the separate transport credentials are configured, transport remains
 * fully operational on its existing Lovable tables. Once both server-only
 * secrets exist, only mototaxi_* tables and transport RPCs are routed to the
 * isolated Supabase transport schema. This module must remain server-only.
 */
export function withTransportTables<T extends object>(fallback: T): T {
  const url = process.env["TRANSPORT_SUPABASE_URL"];
  const serviceRoleKey = process.env["TRANSPORT_SUPABASE_SERVICE_ROLE_KEY"];

  // Migration is intentionally deferred: do not break transport on production
  // while the separate database credentials have not yet been configured.
  if (!url || !serviceRoleKey) {
    return fallback;
  }

  const transport = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  return new Proxy(fallback, {
    get(target, property, receiver) {
      if (property === "rpc") {
        return (functionName: string, args?: Record<string, unknown>) =>
          TRANSPORT_RPCS.has(functionName)
            ? transport.schema("transport").rpc(functionName, args)
            : (target as unknown as { rpc: (fn: string, args?: Record<string, unknown>) => any }).rpc(functionName, args);
      }
      if (property === "from") {
        return (table: string) => {
          const transportTable = TRANSPORT_TABLES[table];
          return transportTable
            ? transport.schema("transport").from(transportTable)
            : (target as unknown as { from: (table: string) => any }).from(table);
        };
      }

      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
