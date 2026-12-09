import { createClient } from "@supabase/supabase-js";

const TRANSPORT_TABLES: Record<string, string> = {
  mototaxi_drivers: "drivers",
  mototaxi_passengers: "passengers",
  mototaxi_ride_requests: "ride_requests",
  mototaxi_ride_reviews: "ride_reviews",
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
