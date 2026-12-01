import { describe, it, expect, mock, beforeEach } from "bun:test";
let state: Record<string, any> | null = null;
let messageRequests = 0;
let dbRequests = 0;
function table() {
  dbRequests++;
  const query: any = {
    select: () => query, eq: () => query, is: () => query, lte: () => query, order: () => query, limit: () => query,
    upsert: async (row: any) => { state ??= { ...row, status: "pending", message_id: null }; return { error: null }; },
    single: async () => ({ data: state, error: null }),
    then: (resolve: any) => resolve({ data: [], error: null }),
  };
  // Pending-message existence is empty for callback recovery, populated for sendPending.
  return query;
}
mock.module("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (name: string) => {
    const q = table();
    if (name === "whatsapp_customer_messages") q.then = (resolve: any) => resolve({ data: state ? [state] : [], error: null });
    return q;
  },
  rpc: async () => { throw new Error("Pending templates must never claim a send"); },
} }));
const { queueBuyerConfirmation } = await import("../src/lib/whatsapp-buyer.server");
const reservation = "dd019918-12a3-4e89-8d61-d65177d6ca98";
beforeEach(() => {
  state = null; dbRequests = 0; messageRequests = 0;
  process.env['WHATSAPP_API_KEY'] = 'test-key'; process.env['LOVABLE_API_KEY'] = 'test-key';
  globalThis.fetch = mock(async (url: any) => {
    if (String(url).endsWith('/messages')) messageRequests++;
    return Response.json({ data: [{ name: 'bazar_encomenda_registada', language: 'pt_PT', status: 'PENDING' }] });
  }) as typeof fetch;
});
describe("automatic order confirmation safety", () => {
  it("does not touch the database or WhatsApp without explicit consent", async () => {
    const result = await queueBuyerConfirmation({ consent: false, recipientPhone: '931243054', buyerName: 'Teste', reservationId: reservation });
    expect(result.sent).toBe(false); expect(dbRequests).toBe(0); expect(messageRequests).toBe(0);
  });
  it("persists a opted-in order while the template awaits approval, without claiming delivery", async () => {
    const result = await queueBuyerConfirmation({ consent: true, recipientPhone: '931243054', buyerName: 'Teste', reservationId: reservation, trackingCodes: ['BB-TEST'] });
    expect(state?.['reservation_id']).toBe(reservation);
    expect(state?.['recipient']).toBe('244931243054');
    expect(state?.['order_code']).toBe('BB-TEST');
    expect(state?.['status']).toBe('pending');
    expect(result.sent).toBe(false); expect(messageRequests).toBe(0);
  });
});
