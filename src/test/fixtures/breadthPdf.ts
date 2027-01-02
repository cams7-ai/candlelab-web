import type { RunReport } from "../../runPdf";
import type { Candle, Dataset, Run } from "../../types";
import { dataset, runs, session } from "../../mocks/fixtures";

export function breadthPdfFixture(count = 96) {
  const symbols = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT", "XRPUSDT"];
  const first = Date.UTC(2026, 5, 11);
  const step = 3_600_000;
  const sources = symbols.map((symbol, asset) => {
    const candles: Candle[] = Array.from({ length: count }, (_, i) => {
      const price = [60000, 3000, 500, 100, 1][asset] + i / 100;
      return {
        open_time_ms: first + i * step,
        close_time_ms: first + (i + 1) * step - 1,
        open: String(price),
        high: String(price + 1),
        low: String(price - 0.5),
        close: String(price + 0.2),
        base_volume: "1000",
      };
    });
    const source: Dataset = {
      ...dataset,
      id: `candles-${symbol}`,
      name: `${symbol}_hourly`,
      symbol,
      base_asset: symbol.replace("USDT", ""),
      quote_asset: "USDT",
      interval: "1h",
      candle_count: count,
      first_open_time_ms: first,
      last_open_time_ms: first + (count - 1) * step,
      content_hash: String(asset + 1).repeat(64),
    };
    return { dataset: source, candles };
  });
  const main = sources[0];
  const run: Run = {
    ...runs[0],
    id: "breadth-pdf",
    kind: "analysis",
    strategy_id: "INDICATOR_ANALYSIS@1",
    summary: null,
    dataset_snapshot: {
      id: main.dataset.id,
      content_hash: main.dataset.content_hash,
    },
    parameters: {
      indicators_json: JSON.stringify({
        indicators: [
          {
            key: "breadth",
            indicator_id: "BREADTH_LINE@1",
            parameters: {
              source: "Datasets vinculados",
              universe_json: JSON.stringify(symbols),
              snapshot_json: "[]",
            },
          },
        ],
      }),
    },
    policy: {
      analysis_sources: JSON.stringify({
        breadth: Object.fromEntries(
          sources.map(({ dataset: d }) => [
            d.symbol,
            {
              id: d.id,
              symbol: d.symbol,
              interval: d.interval,
              content_hash: d.content_hash,
            },
          ]),
        ),
      }),
    },
    series_metadata: {
      breadth__value: {
        label: "Linha A/D",
        unit: "count",
        pane: "breadth",
        style: "line",
      },
    },
  };
  const report: RunReport = {
    session: { ...session, dataset_id: main.dataset.id },
    dataset: main.dataset,
    run,
    candles: main.candles,
    analysisSources: sources,
    events: [],
    equity: [],
    strategyName: "Linha A/D multiativos",
    indicators: main.candles.map((c, i) => ({
      open_time_ms: c.open_time_ms,
      values: { breadth__value: String(i - 10) },
    })),
    generatedAt: new Date(Date.UTC(2027, 0, 2)),
  };
  return { report, sources, symbols, first, step };
}
