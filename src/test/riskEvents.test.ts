import { expect, it } from "vitest";
import { eventDetails } from "../eventPresentation";
import type { TradeEvent } from "../types";
it("explica proteção intrabar e liquidação final no histórico compartilhado pelo PDF", () => {
  const base = {
    id: "fill",
    seq: 1,
    kind: "fill",
    side: "SELL",
    signal_id: "signal",
    open_time_ms: 60000,
    occurred_at_ms: 119999,
  } as TradeEvent;
  const stop = eventDetails({
    ...base,
    order_type: "PROTECTIVE_STOP@1",
    trigger_price: "94",
    valid_open_time_ms: 60000,
    time_resolution: "INTRABAR_UNKNOWN",
    reason: "STOP_AND_TARGET_STOP_FIRST",
  }).join(" ");
  expect(stop).toContain("prioridade conservadora para o stop");
  expect(stop).toContain("gatilho 94");
  expect(stop).toContain("horário exato indisponível");
  const end = eventDetails({
    ...base,
    order_type: "REPORT_MARKET_RISK@1",
    time_resolution: "CLOSE",
    reason: "END_OF_DATASET",
  }).join(" ");
  expect(end).toContain("Liquidação no fechamento final");
  expect(end).toContain("Execução no fechamento");
});
