import { expect, test } from "bun:test";

import { ACTIVE_RIDE, ENDED_RIDE, rideStatusLabel, WAITING_RIDE } from "./ride-labels";

test("every ride state the passenger can see has its own wording", () => {
  for (const status of [...ACTIVE_RIDE, ...WAITING_RIDE, ...ENDED_RIDE, "concluida"]) {
    expect(rideStatusLabel(status)).not.toBe("Estado da viagem actualizado");
  }
});

test("a state this version does not know still shows a neutral line", () => {
  expect(rideStatusLabel("novo_estado")).toBe("Estado da viagem actualizado");
});
