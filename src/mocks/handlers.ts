import {
  validateStrategyObservations,
  hasStrategyObservationSource,
} from "../strategyObservations";
import type { StoredSource } from "../externalSourceApi";
import { validateExternalObservations } from "../externalObservationSources";
import { priceTargetMock } from "../priceTargetMock";
import { http, HttpResponse } from "msw";
import {
  strategyCompatibilityDefinitions,
  strategyAliases,
  indicatorCatalog,
  indicatorCompatibilityDefinitions,
  indicatorAliases,
  reportSeries,
} from "./reportCatalog";
import {
  candles,
  dataset,
  session,
  runs,
  strategies,
  summary,
  makeSeries,
} from "./fixtures";
import type {
  BinanceInput,
  Candle,
  Dataset,
  Run,
  Session,
  SessionTimeWindow,
  TimeWindowRange,
  Strategy,
} from "../types";
import { gridCount, gridCombinationError, memberKey } from "../combinations";
import {
  findConfigurationUsage,
  configurationDeletionBlocked,
} from "../configurationUsage";
import {
  candleDatasetName,
  parameterValue,
  strategyParameters,
} from "../utils";
import type { CombinationDefinition, StrategyCombination } from "../types";
function combinable(strategy: Strategy) {
  return (
    strategy.combinable !== false &&
    !["DCA@1"].includes(strategy.id) &&
    (!strategy.required_data?.length ||
      strategy.id.split("@")[0] === "RANKING_CONFIRMATION")
  );
}

function auxiliaryMembers(
  definition: CombinationDefinition,
): { strategy_id: string; parameters: Record<string, string | number> }[] {
  if (definition.kind !== "custom")
    return [
      {
        strategy_id: definition.strategy_id!,
        parameters: definition.parameters,
      },
    ];
  return definition.members.flatMap((member) =>
    member.combination ? auxiliaryMembers(member.combination) : [member],
  );
}

import { aggregateVisualCandles, visualIntervals } from "../visualCandles";
import { secondaryIntervals } from "../candleIntervals";
function validVisualSource(
  main: Dataset | undefined,
  aux: Dataset | undefined,
) {
  if (!main || !aux) return false;
  const duration = visualIntervals[aux.interval];
  const primary = visualIntervals[main.interval];
  const rows = store.candles[aux.id] ?? [];
  return (
    main.symbol === aux.symbol &&
    secondaryIntervals.some((interval) => interval === aux.interval) &&
    duration < primary &&
    primary % duration === 0 &&
    !!aggregateVisualCandles(rows, duration, duration).length &&
    rows[0].open_time_ms <= main.first_open_time_ms &&
    rows.at(-1)!.close_time_ms >= main.last_open_time_ms + primary - 1
  );
}
function secondaryUsage(id: string) {
  const sessions = store.sessions.filter(
    (s) => s.dataset_id === id || s.visual_dataset_id === id,
  );
  return {
    runs: store.runs
      .filter((run) => {
        if (
          sessions.some((s) => s.id === run.session_id) ||
          run.dataset_snapshot?.id === id ||
          run.policy?.intrabar_dataset_id === id
        )
          return true;
        const snapshots = JSON.parse(run.policy?.analysis_sources ?? "{}");
        return Object.values(snapshots).some((sources) =>
          Object.values(sources as Record<string, { id: string }>).some(
            (source) => source.id === id,
          ),
        );
      })
      .map(({ id, session_id, status }) => ({ id, session_id, status })),
    primary_sessions: sessions
      .filter((s) => s.dataset_id === id)
      .map(({ id, name }) => ({ id, name })),
  };
}
function visualLinkUsage(mainId: string, auxiliaryId: string) {
  const link = store.visualSources.find(
    (item) => item.mainId === mainId && item.auxiliaryId === auxiliaryId,
  )!;
  const main = store.datasets.find((item) => item.id === mainId)!;
  const auxiliary = store.datasets.find((item) => item.id === auxiliaryId)!;
  const wider =
    auxiliary.first_open_time_ms < main.first_open_time_ms ||
    auxiliary.last_open_time_ms + visualIntervals[auxiliary.interval] >
      main.last_open_time_ms + visualIntervals[main.interval];
  const reused = link.reused ?? (wider ? true : null);
  const shared = store.visualSources.some(
    (item) => item.auxiliaryId === auxiliaryId && item.mainId !== mainId,
  );
  return {
    ...secondaryUsage(auxiliaryId),
    reused,
    shared,
    unlink_only: reused !== false || shared,
  };
}
interface Store {
  visualSources: { mainId: string; auxiliaryId: string; reused?: boolean }[];
  externalSources: StoredSource[];
  combinations: StrategyCombination[];
  datasets: Dataset[];
  sessions: Session[];
  timeWindows: SessionTimeWindow[];
  runs: Run[];
  candles: Record<string, Candle[]>;
}
const storageKey = "candlelab-demo-v1";
function seed(): Store {
  return structuredClone({
    visualSources: [],
    combinations: [],
    externalSources: [],
    datasets: [dataset],
    sessions: [session],
    timeWindows: [],
    runs,
    candles: { [dataset.id]: candles },
  });
}
function restore(): Store {
  try {
    const raw =
      typeof localStorage !== "undefined"
        ? localStorage.getItem(storageKey)
        : null;
    return raw ? { ...seed(), ...JSON.parse(raw) } : seed();
  } catch {
    return seed();
  }
}
let store = restore();
let polls: Record<string, number> = {};
export function resetStore() {
  store = seed();
  polls = {};
  save();
}
function save() {
  if (typeof localStorage !== "undefined")
    localStorage.setItem(storageKey, JSON.stringify(store));
}

function normalizeCombination(
  body: CombinationDefinition,
  depth = 1,
  counter = { leaves: 0 },
): CombinationDefinition {
  if (depth > 4)
    throw new Error("Combinações aceitam até 4 níveis de agrupamento.");
  if (
    typeof body.name !== "string" ||
    !body.name.trim() ||
    body.name.trim().length > 200
  )
    throw new Error("Informe um nome de até 200 caracteres.");
  if (!["preset", "custom", "strategy"].includes(body.kind))
    throw new Error("Tipo de combinação inválido.");
  const normalize = (id: string, values: Record<string, string | number>) => {
    const strategy = [...strategies, ...strategyCompatibilityDefinitions].find(
      (s) => s.id === id,
    );
    if (!strategy) throw new Error("Estratégia inexistente.");
    const parsed = strategyParameters(strategy, values);
    return parsed;
  };
  const definition: CombinationDefinition = {
    ...(body.auxiliary_filename
      ? { auxiliary_filename: body.auxiliary_filename }
      : {}),
    name: body.name.trim(),
    kind: body.kind,
    strategy_id: body.strategy_id ?? null,
    parameters: body.parameters ?? {},
    members: body.members ?? [],
    buy_rule: body.buy_rule ?? "all",
    sell_rule: body.sell_rule ?? "any",
  };
  if (
    !["all", "any"].includes(definition.buy_rule) ||
    !["all", "any"].includes(definition.sell_rule)
  )
    throw new Error("Regra inválida.");
  if (definition.kind !== "custom") {
    if (
      definition.members.length ||
      definition.buy_rule !== "all" ||
      definition.sell_rule !== "any" ||
      ![...strategies, ...strategyCompatibilityDefinitions].some(
        (s) =>
          s.id === definition.strategy_id &&
          (definition.kind === "preset"
            ? s.category === "combination"
            : s.category !== "combination"),
      )
    )
      throw new Error("Selecione uma combinação publicada.");
    const strategy = [...strategies, ...strategyCompatibilityDefinitions].find(
      (s) => s.id === definition.strategy_id,
    )!;
    if (depth > 1 && !combinable(strategy))
      throw new Error(
        "Combinação publicada incompatível com composição Spot OHLCV.",
      );
    definition.parameters = normalize(
      definition.strategy_id!,
      definition.parameters,
    );
    counter.leaves += 1;
  } else {
    if (
      definition.strategy_id ||
      Object.keys(definition.parameters).length ||
      definition.members.length < 2 ||
      definition.members.length > 8 ||
      new Set(definition.members.map(memberKey)).size !==
        definition.members.length
    )
      throw new Error("Selecione de 2 a 8 estratégias distintas.");
    definition.members = definition.members.map((member) => {
      if (member.combination) {
        if (member.strategy_id || Object.keys(member.parameters ?? {}).length)
          throw new Error("Um grupo recebe somente o snapshot da combinação.");
        return {
          strategy_id: "",
          parameters: {},
          combination: normalizeCombination(
            member.combination,
            depth + 1,
            counter,
          ),
        };
      }
      counter.leaves += 1;
      const strategy = [
        ...strategies,
        ...strategyCompatibilityDefinitions,
      ].find((s) => s.id === member.strategy_id);
      if (!strategy || !combinable(strategy))
        throw new Error("Estratégia incompatível com composição Spot OHLCV.");
      return {
        ...member,
        parameters: normalize(member.strategy_id, member.parameters),
      };
    });
  }
  if (counter.leaves > 64)
    throw new Error("Combinações aceitam até 64 estratégias no total.");
  if (
    definition.kind === "custom" &&
    !definition.members.some(
      (m) =>
        m.combination?.kind === "custom" ||
        ([...strategies, ...strategyCompatibilityDefinitions].find(
          (s) => s.id === (m.combination?.strategy_id ?? m.strategy_id),
        )?.composition_role ?? "signal") === "signal",
    )
  )
    throw new Error(
      "Inclua pelo menos uma estratégia de sinal, além de filtros e saídas.",
    );
  if (gridCount(definition) > 1) throw new Error(gridCombinationError);
  if (
    definition.kind === "custom" &&
    !gridCount(definition) &&
    definition.members.some((member) => {
      const id = member.combination?.strategy_id ?? member.strategy_id;
      const parameters = member.combination?.parameters ?? member.parameters;
      return (
        id === "GRID_REGIME@1" && parameters.regime_action === "disable_grid"
      );
    })
  )
    throw new Error(
      "A ação Desativar grade exige uma grade na mesma composição.",
    );
  return definition;
}

const base = "*/api/v1";
const errorResponse = (
  status: number,
  message: string,
  details: unknown = null,
) =>
  HttpResponse.json(
    {
      error: {
        code:
          status === 422
            ? "VALIDATION_ERROR"
            : status === 404
              ? "NOT_FOUND"
              : "UNAVAILABLE",
        message,
        details,
      },
    },
    { status },
  );
const error = errorResponse;
function page<T>(items: T[], request: Request) {
  const url = new URL(request.url);
  const from = Number(url.searchParams.get("cursor") || 0);
  const limit = Number(url.searchParams.get("limit") || 75);
  return HttpResponse.json({
    items: items.slice(from, from + limit),
    next_cursor: from + limit < items.length ? String(from + limit) : null,
  });
}
function storeDataset(
  symbol: string,
  interval: string,
  data: Candle[],
  source: string,
  name?: string,
) {
  const item: Dataset = {
    id: crypto.randomUUID(),
    name:
      name ||
      candleDatasetName(
        symbol,
        interval,
        data[0].open_time_ms,
        data.at(-1)!.open_time_ms,
      ),
    symbol,
    interval,
    source,
    base_asset: symbol.replace(/USDT$/, ""),
    quote_asset: "USDT",
    candle_count: data.length,
    first_open_time_ms: data[0].open_time_ms,
    last_open_time_ms: data.at(-1)!.open_time_ms,
    content_hash: "synthetic-" + crypto.randomUUID(),
  };
  store.datasets.push(item);
  store.candles[item.id] = data;
  save();
  return item;
}
function publishExternalDemo(
  source: Omit<StoredSource, "id" | "observation_count" | "synthetic">,
) {
  const count = hasStrategyObservationSource(source.indicator_id)
    ? validateStrategyObservations(
        source.snapshot_json ?? "[]",
        source.indicator_id,
      ).length
    : validateExternalObservations(
        source.indicator_id,
        source.snapshot_json ?? "[]",
        {
          contract_symbol: source.symbol,
          quote_currency: source.currency ?? "USDT",
        },
      );
  const existing = store.externalSources.find(
    (item) =>
      item.indicator_id === source.indicator_id &&
      item.symbol === source.symbol &&
      item.currency === source.currency &&
      item.source === source.source &&
      item.snapshot_json === source.snapshot_json,
  );
  if (existing) return existing;
  const saved: StoredSource = {
    ...source,
    id: crypto.randomUUID(),
    observation_count: count,
    synthetic:
      source.source.startsWith("MOCK_PRICE_TARGET@1") ||
      source.source.startsWith("MOCK_OPEN_INTEREST@1") ||
      source.source.startsWith("MOCK_SCALPING@1") ||
      source.source.startsWith("MOCK_ARBITRAGE@1") ||
      source.source.startsWith("MOCK_MARKET_MAKING@1") ||
      source.source.startsWith("MOCK_PAIRS_TRADING@1") ||
      source.source.startsWith("MOCK_MACHINE_LEARNING@1") ||
      source.source.startsWith("MOCK_MOMENTUM_RANKING@2"),
  };
  store.externalSources.push(saved);
  save();
  return saved;
}
export const handlers = [
  http.get(base + "/external-sources/machine-learning/replay-context", () =>
    HttpResponse.json({ available: false, reason: "DEMO_REQUIRES_API" }),
  ),
  http.get(base + "/external-sources/pairs-trading/replay-context", () =>
    HttpResponse.json({ available: false, reason: "DEMO_REQUIRES_API" }),
  ),
  http.get(base + "/external-sources/market-making/replay-context", () =>
    HttpResponse.json({ available: false, reason: "DEMO_REQUIRES_API" }),
  ),
  http.get(base + "/external-sources/arbitrage/replay-context", () =>
    HttpResponse.json({ available: false, reason: "DEMO_REQUIRES_API" }),
  ),
  http.get(base + "/external-sources/scalping/replay-context", () =>
    HttpResponse.json({ available: false, reason: "DEMO_REQUIRES_API" }),
  ),
  http.get(base + "/external-sources/scalping/coverage", ({ request }) => {
    const params = new URL(request.url).searchParams;
    const dataset = store.datasets.find(
      (item) => item.id === params.get("dataset_id"),
    );
    if (!dataset) return errorResponse(404, "Dataset não encontrado.");
    return HttpResponse.json({
      mode: params.get("mode"),
      symbol: dataset.symbol,
      required: dataset.candle_count,
      available: 0,
      missing: dataset.candle_count,
      first_missing_open_time_ms: dataset.first_open_time_ms,
      method: "SPOT_TOP_BOOK_FLOW60S@1",
    });
  }),
  http.get(base + "/external-sources/scalping/collection", ({ request }) => {
    const params = new URL(request.url).searchParams;
    return HttpResponse.json({
      status: "IDLE",
      mode: params.get("mode"),
      symbol: params.get("symbol"),
      observation_count: 0,
    });
  }),
  http.post(base + "/external-sources/scalping/collection", () =>
    errorResponse(
      503,
      "A coleta exige a API do CandleLab em execução. Para demonstração, configure a fonte REST/WebSocket na API ou importe observações JSON.",
    ),
  ),
  http.post(base + "/external-sources/scalping/collection/stop", () =>
    HttpResponse.json({ status: "STOPPED", observation_count: 0 }),
  ),
  http.post(base + "/external-sources/scalping/spot", () =>
    errorResponse(
      422,
      "Não há observações coletadas para todas as aberturas do dataset.",
    ),
  ),
  http.get(base + "/external-sources/arbitrage/coverage", ({ request }) => {
    const params = new URL(request.url).searchParams;
    const dataset = store.datasets.find(
      (item) => item.id === params.get("dataset_id"),
    );
    if (!dataset) return errorResponse(404, "Dataset não encontrado.");
    return HttpResponse.json({
      mode: params.get("mode"),
      symbol: dataset.symbol,
      required: dataset.candle_count,
      available: 0,
      missing: dataset.candle_count,
      first_missing_open_time_ms: dataset.first_open_time_ms,
      method: "ARBITRAGE_TWO_BOOKS@1",
    });
  }),
  http.get(base + "/external-sources/arbitrage/collection", ({ request }) => {
    const params = new URL(request.url).searchParams;
    return HttpResponse.json({
      status: "IDLE",
      mode: params.get("mode"),
      symbol: params.get("symbol"),
      observation_count: 0,
    });
  }),
  http.post(base + "/external-sources/arbitrage/collection", () =>
    errorResponse(
      503,
      "A coleta exige a API do CandleLab em execução. Para demonstração, configure a fonte REST/WebSocket na API ou importe observações JSON.",
    ),
  ),
  http.post(base + "/external-sources/arbitrage/collection/stop", () =>
    HttpResponse.json({ status: "STOPPED", observation_count: 0 }),
  ),
  http.post(base + "/external-sources/arbitrage/spot", () =>
    errorResponse(
      422,
      "Não há observações coletadas para todas as aberturas do dataset.",
    ),
  ),
  http.post(base + "/external-sources/market-making/mockoon", () =>
    errorResponse(
      503,
      "A consulta HTTP/WebSocket exige a API do CandleLab com o Mockoon Market Making 10 configurado.",
    ),
  ),
  http.post(base + "/external-sources/pairs-trading/:provider", () =>
    errorResponse(
      503,
      "A consulta de ETHUSDT exige a API do CandleLab em execução. Configure o Mockoon Pairs Trading 11 ou consulte a Binance oficial pela API.",
    ),
  ),
  http.post(base + "/external-sources/momentum-ranking/:provider", () =>
    errorResponse(
      503,
      "A consulta de ranking exige a API do CandleLab. Configure o Mockoon Momentum Ranking 18 ou consulte a Binance oficial pela API.",
    ),
  ),
  http.post(base + "/external-sources/machine-learning/mockoon", () =>
    errorResponse(
      503,
      "A consulta de previsões exige a API do CandleLab e o Mockoon Machine Learning 12 configurado.",
    ),
  ),
  http.get(base + "/external-sources", ({ request }) => {
    const url = new URL(request.url);
    const sources = store.externalSources.filter(
      (item) =>
        (!url.searchParams.get("indicator_id") ||
          item.indicator_id === url.searchParams.get("indicator_id")) &&
        (!url.searchParams.get("symbol") ||
          item.symbol === url.searchParams.get("symbol")),
    );
    return page(
      sources.map(({ snapshot_json: _snapshot, ...item }) => item),
      request,
    );
  }),
  http.post(base + "/external-sources", async ({ request }) => {
    try {
      return HttpResponse.json(
        publishExternalDemo(
          (await request.json()) as Parameters<typeof publishExternalDemo>[0],
        ),
      );
    } catch (error) {
      return errorResponse(
        422,
        error instanceof Error ? error.message : "Observações inválidas.",
      );
    }
  }),
  http.post(base + "/external-sources/analyst-mock", async ({ request }) => {
    const body = (await request.json()) as {
      dataset_id: string;
      currency: string;
    };
    const main = store.datasets.find((item) => item.id === body.dataset_id);
    if (!main) return error(404, "Dataset não encontrado.");
    const mock = priceTargetMock(main);
    const rows = JSON.parse(mock.snapshot_json).map(
      (row: Record<string, unknown>) => ({
        ...row,
        currency: body.currency ?? "USDT",
      }),
    );
    return HttpResponse.json(
      publishExternalDemo({
        indicator_id: "ANALYST_PRICE_TARGET@1",
        symbol: main.symbol,
        currency: body.currency ?? "USDT",
        name: "Demonstração — consenso de analistas",
        source: "MOCK_PRICE_TARGET@1 — demonstração, sem consenso real",
        snapshot_json: JSON.stringify(rows),
      }),
    );
  }),
  http.post(
    base + "/external-sources/open-interest/mockoon",
    async ({ request }) => {
      const body = (await request.json()) as { dataset_id: string };
      const main = store.datasets.find((item) => item.id === body.dataset_id);
      if (!main) return error(404, "Dataset não encontrado.");
      if (main.candle_count > 100000)
        return error(
          422,
          "A fonte de demonstração aceita sessões com até 100000 candles.",
        );
      const duration = visualIntervals[main.interval] ?? 300000;
      const rows = Array.from({ length: main.candle_count }, (_, i) => ({
        observed_at_ms: main.first_open_time_ms + i * duration,
        quantity: String(12500 + (i % 4) * 25),
        value_usdt: String((12500 + (i % 4) * 25) * 70000),
      }));
      return HttpResponse.json(
        publishExternalDemo({
          indicator_id: "OPEN_INTEREST@1",
          symbol: main.symbol,
          name: "Demonstração — Open Interest",
          source: "MOCK_OPEN_INTEREST@1 — demonstração, observações fictícias",
          snapshot_json: JSON.stringify(rows),
        }),
      );
    },
  ),
  http.post(base + "/external-sources/open-interest/binance", () =>
    error(
      503,
      "Use a API conectada para buscar Open Interest real na Binance Futures.",
    ),
  ),
  http.get(base + "/external-sources/:id", ({ params }) => {
    const source = store.externalSources.find((item) => item.id === params.id);
    return source
      ? HttpResponse.json(source)
      : error(404, "Fonte externa não encontrada.");
  }),
  http.get(base + "/instruments", () =>
    HttpResponse.json({
      acquisition_limits: {
        max_candles: 300000,
        max_per_request: 1000,
        interval_ms: visualIntervals,
      },
      items: [
        {
          symbol: "BTCUSDT",
          base_asset: "BTC",
          quote_asset: "USDT",
          intervals: ["5m", "1m", "3m", "15m", "30m", "1h"],
        },
        {
          symbol: "ETHUSDT",
          base_asset: "ETH",
          quote_asset: "USDT",
          intervals: ["5m", "1m", "3m", "15m", "30m", "1h"],
        },
      ],
    }),
  ),
  http.get(base + "/indicators", () =>
    HttpResponse.json({
      contract_version: "INDICATORS@2",
      items: indicatorCatalog,
      aliases: indicatorAliases,
    }),
  ),
  http.get(base + "/indicators/:id", ({ params }) => {
    const definition = [
      ...indicatorCatalog,
      ...indicatorCompatibilityDefinitions,
    ].find((item) => item.id === params.id);
    return definition
      ? HttpResponse.json(definition)
      : HttpResponse.json(
          {
            error: {
              code: "VALIDATION",
              message: "Indicador desconhecido.",
              details: [],
            },
          },
          { status: 422 },
        );
  }),
  http.get(base + "/strategies", () =>
    HttpResponse.json({
      contract_version: "STRATEGIES@2",
      aliases: strategyAliases,
      items: strategies.map((strategy) => ({
        ...strategy,
        combinable: combinable(strategy),
      })),
    }),
  ),
  http.get(base + "/strategies/:id", ({ params }) => {
    const definition = [
      ...strategies,
      ...strategyCompatibilityDefinitions,
    ].find((item) => item.id === params.id);
    return definition
      ? HttpResponse.json({ ...definition, combinable: combinable(definition) })
      : error(422, "Estratégia desconhecida.");
  }),
  http.get(base + "/datasets", ({ request }) => {
    if (new URL(request.url).searchParams.get("include_links") !== "true")
      return page(store.datasets, request);
    const published = new Set(store.datasets.map((d) => d.id));
    const links = store.visualSources.filter(
      (link) => published.has(link.mainId) && published.has(link.auxiliaryId),
    );
    return page(
      store.datasets.map((dataset) => ({
        ...dataset,
        secondary_source_ids: links
          .filter((link) => link.mainId === dataset.id)
          .map((link) => link.auxiliaryId),
        is_secondary: links.some((link) => link.auxiliaryId === dataset.id),
      })),
      request,
    );
  }),
  http.post(base + "/datasets/binance", async ({ request }) => {
    const body = (await request.json()) as BinanceInput;
    if (
      !body.symbol ||
      !body.interval ||
      (body.limit != null &&
        (!Number.isInteger(body.limit) || body.limit < 1 || body.limit > 1000))
    )
      return error(422, "Consulta inválida.", { field: "limit" });
    const durations: Record<string, number> = {
      ...visualIntervals,
      "1d": 86400000,
    };
    const step = durations[body.interval] ?? 300000;
    const first = body.startTime
      ? Date.parse(body.startTime)
      : body.endTime
        ? Date.parse(body.endTime) - ((body.limit ?? 500) - 1) * step
        : startTime();
    const count = Math.max(
      1,
      Math.min(
        body.limit ?? 500,
        body.endTime
          ? Math.floor((Date.parse(body.endTime) - first) / step) + 1
          : 500,
      ),
    );
    const data = Array.from({ length: count }, (_, i) => ({
      ...candles[i % candles.length],
      open_time_ms: first + i * step,
      close_time_ms: first + (i + 1) * step - 1,
    }));
    return HttpResponse.json(
      storeDataset(
        body.symbol,
        body.interval,
        data,
        "SYNTHETIC",
        candleDatasetName(
          body.symbol,
          body.interval,
          body.startTime ? Date.parse(body.startTime) : data[0].open_time_ms,
          body.endTime ? Date.parse(body.endTime) : data.at(-1)!.open_time_ms,
        ),
      ),
    );
  }),
  http.post(base + "/datasets", async ({ request }) => {
    const body = await request.formData();
    const file = body.get("file");
    if (!file || typeof file === "string")
      return error(422, "Selecione um arquivo.", { field: "file" });
    try {
      const rows = JSON.parse(await file.text());
      if (!Array.isArray(rows) || !rows.length)
        throw new Error("O arquivo deve conter uma lista não vazia.");
      for (let i = 0; i < rows.length; i++) {
        if (!Array.isArray(rows[i]) || rows[i].length !== 12)
          return error(422, "Candle inválido.", {
            line: i + 1,
            field: "file",
            message: "Esperados 12 campos Binance.",
          });
      }
      const data: Candle[] = rows.map((r: unknown[]) => ({
        open_time_ms: Number(r[0]),
        close_time_ms: Number(r[6]),
        open: String(r[1]),
        high: String(r[2]),
        low: String(r[3]),
        close: String(r[4]),
        base_volume: String(r[5]),
      }));
      if (data.some((c) => !Number.isFinite(c.open_time_ms)))
        throw new Error("Abertura inválida.");
      data.sort((a, b) => a.open_time_ms - b.open_time_ms);
      return HttpResponse.json(
        storeDataset(
          String(body.get("symbol")),
          String(body.get("interval")),
          data,
          "JSON",
          file.name,
        ),
      );
    } catch (err) {
      return error(422, "Arquivo JSON inválido.", {
        field: "file",
        message: String(err),
      });
    }
  }),
  http.get(base + "/datasets/:id/visual-sources", ({ params }) =>
    HttpResponse.json({
      items: store.datasets.filter((d) =>
        store.visualSources.some(
          (s) => s.mainId === params.id && s.auxiliaryId === d.id,
        ),
      ),
    }),
  ),
  http.post(
    base + "/datasets/:id/visual-sources",
    async ({ params, request }) => {
      const body = (await request.json()) as {
        dataset_id: string;
        reused?: boolean;
      };
      const main = store.datasets.find((d) => d.id === params.id);
      const auxiliary = store.datasets.find((d) => d.id === body.dataset_id);
      if (!validVisualSource(main, auxiliary))
        return error(
          422,
          "Conjuntos visuais incompatíveis ou cobertura incompleta.",
          { field: "visual_dataset_id" },
        );
      if (
        !store.visualSources.some(
          (s) => s.mainId === params.id && s.auxiliaryId === body.dataset_id,
        )
      )
        store.visualSources.push({
          mainId: String(params.id),
          auxiliaryId: body.dataset_id,
          reused:
            body.reused ??
            (auxiliary!.first_open_time_ms < main!.first_open_time_ms ||
              auxiliary!.last_open_time_ms +
                visualIntervals[auxiliary!.interval] >
                main!.last_open_time_ms + visualIntervals[main!.interval]),
        });
      save();
      return HttpResponse.json(auxiliary);
    },
  ),
  http.get(base + "/datasets/:id", ({ params }) => {
    const d = store.datasets.find((d) => d.id === params.id);
    return d ? HttpResponse.json(d) : error(404, "Conjunto não encontrado.");
  }),
  http.get(
    base + "/datasets/:id/visual-sources/:auxiliary/usage",
    ({ params }) => {
      if (
        !store.visualSources.some(
          (s) => s.mainId === params.id && s.auxiliaryId === params.auxiliary,
        )
      )
        return error(404, "Vínculo secundário não encontrado.");
      return HttpResponse.json(
        visualLinkUsage(String(params.id), String(params.auxiliary)),
      );
    },
  ),
  http.delete(
    base + "/datasets/:id/visual-sources/:auxiliary",
    ({ params }) => {
      if (
        !store.visualSources.some(
          (s) => s.mainId === params.id && s.auxiliaryId === params.auxiliary,
        )
      )
        return error(404, "Vínculo secundário não encontrado.");
      const usage = visualLinkUsage(
        String(params.id),
        String(params.auxiliary),
      );
      if (usage.unlink_only) {
        store.visualSources = store.visualSources.filter(
          (item) =>
            !(
              item.mainId === params.id && item.auxiliaryId === params.auxiliary
            ),
        );
        save();
        return new HttpResponse(null, { status: 204 });
      }
      if (usage.runs.length || usage.primary_sessions.length)
        return error(
          409,
          "Este conjunto possui processamentos ou sessões principais vinculadas.",
        );
      store.sessions.forEach((s) => {
        if (s.visual_dataset_id === params.auxiliary)
          s.visual_dataset_id = null;
      });
      store.datasets = store.datasets.filter((d) => d.id !== params.auxiliary);
      delete store.candles[String(params.auxiliary)];
      store.visualSources = store.visualSources.filter(
        (s) =>
          s.mainId !== params.auxiliary && s.auxiliaryId !== params.auxiliary,
      );
      save();
      return new HttpResponse(null, { status: 204 });
    },
  ),
  http.delete(base + "/datasets/:id", ({ params }) => {
    if (!store.datasets.some((d) => d.id === params.id))
      return error(404, "Conjunto não encontrado.");
    const sessions = store.sessions.filter(
      (session) =>
        session.dataset_id === params.id ||
        session.visual_dataset_id === params.id,
    );
    if (sessions.length)
      return HttpResponse.json(
        {
          error: {
            code: "DATASET_IN_USE",
            message:
              "Este conjunto de candles não pode ser excluído: existem sessões vinculadas.",
            details: [
              {
                field: "dataset_id",
                sessions: sessions.map(({ id, name }) => ({ id, name })),
              },
            ],
          },
        },
        { status: 409 },
      );
    store.datasets = store.datasets.filter((d) => d.id !== params.id);
    delete store.candles[String(params.id)];
    store.visualSources = store.visualSources.filter(
      (s) => s.mainId !== params.id && s.auxiliaryId !== params.id,
    );
    save();
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(base + "/datasets/:id/candles", ({ params, request }) => {
    const data = store.candles[String(params.id)];
    return data
      ? page(filterTime(data, request), request)
      : error(404, "Conjunto não encontrado.");
  }),
  http.get(base + "/strategy-combinations", ({ request }) =>
    page(store.combinations, request),
  ),
  http.post(base + "/strategy-combinations", async ({ request }) => {
    try {
      const definition = normalizeCombination(
        (await request.json()) as CombinationDefinition,
      );
      if (
        store.combinations.some(
          (c) =>
            c.name.toLocaleLowerCase() === definition.name.toLocaleLowerCase(),
        )
      )
        return error(409, "Já existe uma combinação com esse nome.");
      const saved = { ...definition, id: crypto.randomUUID() };
      store.combinations.push(saved);
      save();
      return HttpResponse.json(saved, { status: 201 });
    } catch (err) {
      return error(
        422,
        err instanceof Error ? err.message : "Combinação inválida.",
      );
    }
  }),
  http.put(base + "/strategy-combinations/:id", async ({ request, params }) => {
    const index = store.combinations.findIndex((c) => c.id === params.id);
    if (index < 0) return error(404, "Combinação não encontrada.");
    try {
      const definition = normalizeCombination(
        (await request.json()) as CombinationDefinition,
      );
      if (
        store.combinations.some(
          (c) =>
            c.id !== params.id &&
            c.name.toLocaleLowerCase() === definition.name.toLocaleLowerCase(),
        )
      )
        return error(409, "Já existe uma combinação com esse nome.");
      const saved = { ...definition, id: String(params.id) };
      store.combinations[index] = saved;
      save();
      return HttpResponse.json(saved);
    } catch (err) {
      return error(
        422,
        err instanceof Error ? err.message : "Combinação inválida.",
      );
    }
  }),
  http.delete(base + "/strategy-combinations/:id", ({ params }) => {
    const target = store.combinations.find((c) => c.id === params.id);
    if (!target) return error(404, "Combinação não encontrada.");
    const usage = findConfigurationUsage(
      target,
      store.combinations,
      store.runs,
    );
    if (configurationDeletionBlocked(usage)) {
      const configuration = target.kind === "strategy";
      const noun = configuration ? "configuração" : "combinação";
      return HttpResponse.json(
        {
          error: {
            code: configuration ? "CONFIGURATION_IN_USE" : "COMBINATION_IN_USE",
            message: `Esta ${noun} não pode ser excluída: existem vínculos ou cópias cuja origem não pode ser descartada.`,
            details: [
              {
                field: "combination_id",
                reason: `Remova os vínculos antes de excluir a ${noun}. Cópias sem identificador de origem exigem revisão.`,
                runs: usage.runs,
                combinations: usage.combinations,
                uncertain_copies: usage.uncertainCopies,
              },
            ],
          },
        },
        { status: 409 },
      );
    }
    store.combinations = store.combinations.filter((c) => c.id !== params.id);
    save();
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(base + "/sessions", ({ request }) => page(store.sessions, request)),
  http.post(base + "/sessions", async ({ request }) => {
    const body = (await request.json()) as Omit<Session, "id">;
    if (!store.datasets.some((d) => d.id === body.dataset_id))
      return error(422, "Conjunto inexistente.", { field: "dataset_id" });
    if (
      body.visual_dataset_id &&
      !validVisualSource(
        store.datasets.find((d) => d.id === body.dataset_id),
        store.datasets.find((d) => d.id === body.visual_dataset_id),
      )
    )
      return error(422, "Fonte visual incompatível.", {
        field: "visual_dataset_id",
      });
    const s = { ...body, id: crypto.randomUUID() };
    store.sessions.push(s);
    save();
    return HttpResponse.json(s, { status: 201 });
  }),
  http.get(base + "/sessions/:id", ({ params }) => {
    const s = store.sessions.find((s) => s.id === params.id);
    return s ? HttpResponse.json(s) : error(404, "Sessão não encontrada.");
  }),
  http.delete(base + "/sessions/:id", ({ params }) => {
    if (!store.sessions.some((s) => s.id === params.id))
      return error(404, "Sessão não encontrada.");
    const runs = store.runs.filter((run) => run.session_id === params.id);
    if (runs.length)
      return HttpResponse.json(
        {
          error: {
            code: "SESSION_IN_USE",
            message:
              "Esta sessão não pode ser excluída: existem processamentos vinculados.",
            details: [
              {
                field: "session_id",
                runs: runs.map(({ id, status }) => ({ id, status })),
              },
            ],
          },
        },
        { status: 409 },
      );
    store.timeWindows = store.timeWindows.filter(
      (w) => w.session_id !== params.id,
    );
    store.sessions = store.sessions.filter((s) => s.id !== params.id);
    save();
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(base + "/sessions/:id/time-windows", ({ params, request }) => {
    if (!store.sessions.some((s) => s.id === params.id))
      return error(404, "Sessão não encontrada.");
    return page(
      store.timeWindows.filter((w) => w.session_id === params.id),
      request,
    );
  }),
  http.post(
    base + "/sessions/:id/time-windows",
    async ({ params, request }) => {
      const session = store.sessions.find((s) => s.id === params.id);
      if (!session) return error(404, "Sessão não encontrada.");
      const body = (await request.json()) as TimeWindowRange & { name: string };
      if (
        typeof body.name !== "string" ||
        !body.name.trim() ||
        body.name.length > 200 ||
        !Number.isSafeInteger(body.start_time_ms) ||
        !Number.isSafeInteger(body.end_time_ms) ||
        body.start_time_ms < 0 ||
        body.start_time_ms > body.end_time_ms ||
        body.end_time_ms > 253402300799999 ||
        !store.candles[session.dataset_id]?.some(
          (c) =>
            c.open_time_ms >= body.start_time_ms &&
            c.open_time_ms <= body.end_time_ms,
        )
      ) {
        return error(422, "Informe um nome e um intervalo válido com candles.");
      }
      if (
        store.timeWindows.some(
          (item) =>
            item.session_id === session.id &&
            item.start_time_ms === body.start_time_ms &&
            item.end_time_ms === body.end_time_ms,
        )
      ) {
        return HttpResponse.json(
          {
            error: {
              code: "TIME_WINDOW_EXISTS",
              message: "Já existe uma janela com este intervalo nesta sessão.",
              details: [],
            },
          },
          { status: 409 },
        );
      }
      const item: SessionTimeWindow = {
        id: crypto.randomUUID(),
        session_id: session.id,
        name: body.name.trim(),
        start_time_ms: body.start_time_ms,
        end_time_ms: body.end_time_ms,
        created_at: new Date().toISOString(),
      };
      store.timeWindows.push(item);
      save();
      return HttpResponse.json(item, { status: 201 });
    },
  ),
  http.delete(base + "/sessions/:id/time-windows/:windowId", ({ params }) => {
    if (!store.sessions.some((s) => s.id === params.id))
      return error(404, "Sessão não encontrada.");
    if (
      !store.timeWindows.some(
        (w) => w.id === params.windowId && w.session_id === params.id,
      )
    )
      return error(404, "Janela não encontrada nesta sessão.");
    store.timeWindows = store.timeWindows.filter(
      (w) => !(w.id === params.windowId && w.session_id === params.id),
    );
    save();
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(base + "/sessions/:id/runs", ({ params, request }) =>
    page(
      store.runs.filter((r) => r.session_id === params.id),
      request,
    ),
  ),
  http.post(base + "/sessions/:id/analyses", () =>
    error(
      503,
      "A análise independente exige API e worker conectados. O modo demonstração não calcula indicadores selecionados.",
    ),
  ),
  http.post(base + "/sessions/:id/runs", async ({ params, request }) => {
    if (!store.sessions.some((s) => s.id === params.id))
      return error(404, "Sessão não encontrada.");
    const incoming = (await request.json()) as Partial<Run> & {
      combination_id?: string;
    };
    if ((incoming as { secondary_signals?: unknown }).secondary_signals) {
      return error(
        503,
        "Sinais com relógio secundário exigem API e worker conectados. A demonstração não simula esse modo.",
      );
    }
    let combination: StrategyCombination | undefined;
    if (incoming.combination_id) {
      if (
        incoming.strategy_id ||
        Object.keys(incoming.parameters ?? {}).length ||
        incoming.auxiliary_filename
      )
        return error(
          422,
          "Selecione estratégia ou combinação, exclusivamente.",
        );
      combination = store.combinations.find(
        (c) => c.id === incoming.combination_id,
      );
      if (!combination) return error(404, "Combinação não encontrada.");
    }
    const body = combination
      ? {
          strategy_id:
            combination.kind === "custom"
              ? "CUSTOM_COMBINATION@1"
              : combination.strategy_id!,
          parameters:
            combination.kind === "custom"
              ? {
                  definition_json: JSON.stringify(
                    Object.fromEntries(
                      Object.entries(combination).filter(
                        ([key]) => key !== "id",
                      ),
                    ),
                  ),
                }
              : structuredClone(combination.parameters),
          ...(combination.auxiliary_filename
            ? { auxiliary_filename: combination.auxiliary_filename }
            : {}),
          combination_snapshot: structuredClone(combination),
        }
      : (incoming as Pick<
          Run,
          "strategy_id" | "parameters" | "auxiliary_filename"
        >);
    if (
      body.strategy_id !== "CUSTOM_COMBINATION@1" &&
      ![...strategies, ...strategyCompatibilityDefinitions].some(
        (s) => s.id === body.strategy_id,
      )
    )
      return error(422, "Estratégia inexistente.", { field: "strategy_id" });
    try {
      const sources =
        body.strategy_id === "CUSTOM_COMBINATION@1"
          ? auxiliaryMembers(
              JSON.parse(String(body.parameters.definition_json)),
            )
          : [{ strategy_id: body.strategy_id, parameters: body.parameters }];
      for (const source of sources) {
        const strategy = [
          ...strategies,
          ...strategyCompatibilityDefinitions,
        ].find((s) => s.id === source.strategy_id);
        if (!strategy?.required_data?.length) continue;
        const rows = JSON.parse(String(source.parameters.auxiliary_json));
        const sess = store.sessions.find((s) => s.id === params.id)!;
        const data = store.candles[sess.dataset_id];
        const ranking = ["RANKING_CONFIRMATION", "MOMENTUM_RANKING"].includes(
          source.strategy_id.split("@")[0],
        );
        if (
          ranking &&
          store.datasets.find((d) => d.id === sess.dataset_id)?.symbol !==
            "BTCUSDT"
        )
          return error(422, "Esta estratégia relativa exige dataset BTCUSDT.");
        if (
          !Array.isArray(rows) ||
          rows.length !== data.length ||
          rows.some(
            (row, index) =>
              row.open_time_ms !== data[index].open_time_ms ||
              strategy.required_data!.some((key) => row[key] == null) ||
              (ranking &&
                (!row.universe?.BTCUSDT ||
                  Object.keys(row.universe).length < 2)),
          )
        )
          return error(
            422,
            "Dados auxiliares incompletos: importe uma observação por candle e todos os campos exigidos.",
          );
      }
    } catch {
      return error(422, "Dados auxiliares: JSON inválido.");
    }
    const run: Run = {
      ...body,
      ...(reportSeries[body.strategy_id]
        ? { series_metadata: structuredClone(reportSeries[body.strategy_id]) }
        : {}),
      id: crypto.randomUUID(),
      session_id: String(params.id),
      created_at: new Date().toISOString(),
      status: "queued",
      summary: null,
      error: null,
    };
    store.runs.push(run);
    save();
    return HttpResponse.json(run, { status: 202 });
  }),
  http.delete(base + "/runs/:id", ({ params }) => {
    const run = store.runs.find((r) => r.id === params.id);
    if (!run) return error(404, "Processamento não encontrado.");
    if (run.status !== "completed" && run.status !== "failed")
      return error(409, "Aguarde o término do processamento para excluir.");
    store.runs = store.runs.filter((r) => r.id !== params.id);
    delete polls[run.id];
    save();
    return new HttpResponse(null, { status: 204 });
  }),
  http.get(base + "/runs/:id", ({ params }) => {
    const run = store.runs.find((r) => r.id === params.id);
    if (!run) return error(404, "Processamento não encontrado.");
    if (run.status === "queued" || run.status === "running") {
      const n = (polls[run.id] = (polls[run.id] ?? 0) + 1);
      run.status = n > 2 ? "completed" : "running";
      if (run.status === "completed") {
        const s = store.sessions.find((s) => s.id === run.session_id)!;
        run.summary = {
          ...summary,
          initial_cash: s.initial_cash,
          initial_equity: s.initial_cash,
          final_cash: s.initial_cash,
          final_equity: s.initial_cash,
          realized_pnl: "0",
          return_pct: "0",
          total_fees: "0",
          buy_fills: 0,
          sell_fills: 0,
          closed_trades: 0,
          win_rate_pct: null,
          max_drawdown_pct: "0",
        };
      }
      save();
    }
    return HttpResponse.json(run);
  }),
  http.get(base + "/runs/:id/series", ({ params, request }) => {
    const run = store.runs.find((r) => r.id === params.id);
    if (!run) return error(404, "Processamento não encontrado.");
    if (run.status !== "completed")
      return error(409, "Séries ainda indisponíveis.");
    const s = store.sessions.find((s) => s.id === run.session_id)!;
    const result = makeSeries(run, store.candles[s.dataset_id]);
    const kind = new URL(request.url).searchParams.get("kind");
    if (kind !== "indicators" && kind !== "events" && kind !== "equity")
      return error(422, "Tipo de série inválido.", { field: "kind" });
    return page(
      filterTime<{ open_time_ms: number }>(result[kind], request),
      request,
    );
  }),
];
function startTime() {
  return dataset.first_open_time_ms;
}
function filterTime<T extends { open_time_ms: number }>(
  items: T[],
  request: Request,
) {
  const q = new URL(request.url).searchParams;
  return items.filter(
    (i) =>
      (!q.has("from_ms") || i.open_time_ms >= Number(q.get("from_ms"))) &&
      (!q.has("to_ms") || i.open_time_ms < Number(q.get("to_ms"))),
  );
}
