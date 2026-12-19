import type { Dataset } from "./types";

export type ObservationStrategy =
  | "SCALPING@1"
  | "ARBITRAGE@1"
  | "MARKET_MAKING@1"
  | "PAIRS_TRADING@1"
  | "MACHINE_LEARNING@1"
  | "MOMENTUM_RANKING@2";

export function hasStrategyObservationSource(
  id: string,
): id is ObservationStrategy {
  return [
    "SCALPING@1",
    "ARBITRAGE@1",
    "MARKET_MAKING@1",
    "PAIRS_TRADING@1",
    "MACHINE_LEARNING@1",
    "MOMENTUM_RANKING@2",
  ].includes(id);
}

export function validateStrategyObservations(
  raw: string,
  strategy: ObservationStrategy = "SCALPING@1",
) {
  const ranking = strategy === "MOMENTUM_RANKING@2";
  const ml = strategy === "MACHINE_LEARNING@1";
  const pairs = strategy === "PAIRS_TRADING@1";
  const arbitrage = strategy === "ARBITRAGE@1";
  const marketMaking = strategy === "MARKET_MAKING@1";
  if (new TextEncoder().encode(raw).length > 8 * 1024 * 1024)
    throw new Error("Arquivo auxiliar excede 8 MiB.");
  const rows = JSON.parse(raw) as Record<string, unknown>[];
  if (!Array.isArray(rows) || !rows.length || rows.length > 100000)
    throw new Error("Importe uma lista de 1 a 100000 observações.");
  let previous = -1;
  for (const row of rows) {
    if (
      !row ||
      typeof row !== "object" ||
      !Number.isSafeInteger(row.open_time_ms) ||
      Number(row.open_time_ms) < 0 ||
      Number(row.open_time_ms) <= previous
    )
      throw new Error("Timestamps devem ser inteiros, únicos e crescentes.");
    previous = Number(row.open_time_ms);
    if (ranking) {
      const universe = row.universe;
      if (
        !universe ||
        typeof universe !== "object" ||
        Array.isArray(universe) ||
        !("BTCUSDT" in universe) ||
        Object.keys(universe).length < 2
      )
        throw new Error(
          "Ranking exige BTCUSDT e pelo menos outro ativo no universo.",
        );
      for (const [symbol, item] of Object.entries(universe)) {
        if (
          !/^[A-Z0-9]{2,30}$/.test(symbol) ||
          !item ||
          typeof item !== "object" ||
          Array.isArray(item)
        )
          throw new Error("Ativo inválido no universo.");
        for (const key of ["roc", "liquidity"]) {
          const value = (item as Record<string, unknown>)[key];
          if (
            typeof value !== "string" ||
            !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value) ||
            Math.abs(Number(value)) > 1e12 ||
            value.replace(/[-.]/g, "").length > 24 ||
            (value.split(".")[1]?.length ?? 0) > 12 ||
            (key === "liquidity" && Number(value) < 0)
          )
            throw new Error(
              `Campo ${key} inválido no universo: use string decimal; liquidez não negativa.`,
            );
        }
      }
    }
    for (const key of ranking
      ? []
      : ml
        ? ["probability"]
        : pairs
          ? ["eth_price", "eth_close"]
          : arbitrage
            ? ["bid", "ask", "bid_b", "ask_b", "capacity_base"]
            : marketMaking
              ? ["bid", "ask", "capacity_base"]
              : ["bid", "ask", "flow", "capacity_base"]) {
      const value = row[key];
      if (
        typeof value !== "string" ||
        !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value) ||
        Math.abs(Number(value)) > 1e12 ||
        (key === "probability"
          ? Number(value) < 0 || Number(value) > 1
          : key === "flow"
            ? Math.abs(Number(value)) > 1
            : Number(value) <= 0)
      )
        throw new Error(
          `Campo ${key} inválido: use uma string decimal nos limites da estratégia.`,
        );
    }
    if (ml) {
      if (
        !Number.isSafeInteger(row.trained_until_ms) ||
        Number(row.trained_until_ms) < 0 ||
        Number(row.trained_until_ms) >= Number(row.open_time_ms)
      )
        throw new Error(
          "trained_until_ms deve ser inteiro não negativo e anterior à abertura da observação.",
        );
      if (
        typeof row.model_id !== "string" ||
        !row.model_id.trim() ||
        row.model_id.length > 200
      )
        throw new Error("Informe model_id com 1 a 200 caracteres.");
    }
    if (marketMaking) {
      for (const key of ["maker_buy_filled", "maker_sell_filled"]) {
        if (typeof row[key] !== "boolean")
          throw new Error(
            `Campo ${key} inválido: use true ou false (booleano).`,
          );
      }
    }
    if (!pairs && !ml && !ranking && Number(row.bid) > Number(row.ask))
      throw new Error("Exija bid <= ask.");
    if (arbitrage && Number(row.bid_b) > Number(row.ask_b))
      throw new Error("Exija bid_b <= ask_b.");
  }
  return rows;
}

export function validateStrategyCoverage(
  raw: string,
  dataset: Dataset,
  strategy: ObservationStrategy = "SCALPING@1",
) {
  if (
    (strategy === "PAIRS_TRADING@1" || strategy === "MOMENTUM_RANKING@2") &&
    (dataset.symbol !== "BTCUSDT" || dataset.quote_asset !== "USDT")
  )
    throw new Error("A estratégia relativa exige dataset BTCUSDT em USDT.");
  const rows = validateStrategyObservations(raw, strategy);
  const step = (
    { "1m": 60000, "5m": 300000, "1h": 3600000 } as Record<string, number>
  )[dataset.interval];
  if (
    !step ||
    rows.length !== dataset.candle_count ||
    rows.at(-1)?.open_time_ms !== dataset.last_open_time_ms ||
    rows.some(
      (row, i) => row.open_time_ms !== dataset.first_open_time_ms + i * step,
    )
  )
    throw new Error(
      "A fonte deve conter exatamente uma observação por abertura do dataset, sem lacunas ou timestamps extras.",
    );
  return rows.length;
}
