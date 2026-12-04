import type { Dataset } from "./types";
/** Explicitly synthetic fixture; never an estimate inferred from market prices. */
export function priceTargetMock(dataset: Dataset) {
  return {
    source:
      "MOCK_PRICE_TARGET@1 — dados fictícios para teste, sem consenso real",
    quote_currency: "USDT",
    snapshot_json: JSON.stringify([
      {
        published_at_ms: dataset.first_open_time_ms,
        horizon_end_ms: Math.min(
          253402300799999,
          dataset.last_open_time_ms + 366 * 86400000,
        ),
        symbol: dataset.symbol,
        currency: "USDT",
        low: "60000",
        mean: "70000",
        high: "80000",
        analyst_count: 3,
        provider: "MOCK — três analistas fictícios",
        source_url: "https://example.invalid/candlelab/price-target-mock",
      },
    ]),
  };
}
