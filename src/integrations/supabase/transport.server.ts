import { createClient } from "@supabase/supabase-js";

const TRANSPORT_RPCS = new Set(["set_mototaxi_driver_availability", "respond_mototaxi_fare_proposal", "accept_mototaxi_ride_request"]);

const TRANSPORT_TABLES: Record<string, string> = {
  mototaxi_drivers: "drivers",
  mototaxi_passengers: "passengers",
  mototaxi_ride_requests: "ride_requests",
  mototaxi_ride_reviews: "ride_reviews",
  mototaxi_driver_locations: "driver_locations",
};

/**
 * Keeps the existing Bazar/Lovable client as the default backend.
 * Only mototaxi_* table operations are routed to the separate transport project.
 * This module is server-only: the service-role key must never be imported by browser code.
 */
export function withTransportTables<T extends { from: (table: string) => any; schema?: (schema: string) => any }>(fallback: T): T {
  const url = process.env["TRANSPORT_SUPABASE_URL"];
  const serviceRoleKey = process.env["TRANSPORT_SUPABASE_SERVICE_ROLE_KEY"];

  if (!url || !serviceRoleKey) {
    throw new Error("O serviço de transporte ainda não está configurado no servidor (TRANSPORT_SUPABASE_URL / TRANSPORT_SUPABASE_SERVICE_ROLE_KEY).");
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
            : target.rpc(functionName, args);
      }
      if (property === "from") {
        return (table: string) => {
          const transportTable = TRANSPORT_TABLES[table];
          return transportTable
            ? transport.schema("transport").from(transportTable)
            : target.from(table);
        };
      }

      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
