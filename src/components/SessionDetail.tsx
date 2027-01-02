import { ListDetails } from "./ListDetails";
import { secondaryParameterEntries } from "../secondarySignals";
import { useSecondaryChart } from "../useSecondaryChart";
import { Fragment, lazy, Suspense, useId } from "react";
import { RunInputDetails } from "./RunInputDetails";
import { AnalysisSourceCharts } from "./AnalysisSourceCharts";
import { ChartNavigation } from "../chartNavigation";
const SecondaryChart = lazy(() => import("./SecondaryChart"));
import { loadChartSeries, loadRunSeries } from "../runSeries";
import { loadAnalysisPdfSources } from "../analysisSourcePdf";
import {
  strategyDefinitions,
  strategyReferences,
  type StrategyCatalog,
} from "../strategyDefinitions";
import { indicatorDefinitions } from "../indicatorDefinitions";
import { IconButton } from "./IconButton";
import { useSessionViewState } from "../useSessionViewState";
import type { AnalysisExportFormat } from "../analysisExport";
import {
  analysisTimeWindow,
  analysisSelections,
  isAnalysis,
} from "../analysis";
import { EventHistory } from "./EventHistory";
import { Icon } from "./Icon";
import { RowDragHandle, SortableHeader, useTableSort } from "./SortableHeader";
import {
  isAuxiliaryParameter,
  runAuxiliaryFiles,
  runParameterLabel,
  runParameterValue,
  runParameters,
  runStrategyName,
} from "../combinations";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { allPages, api, request, resource } from "../api";
import { useQuery } from "../hooks";
import type {
  Candle,
  Dataset,
  Equity,
  Indicator,
  IndicatorDefinition,
  Run,
  Session,
  Strategy,
  Summary,
  TradeEvent,
  TimeWindowRange,
} from "../types";
import { format, formatPercent, utc } from "../utils";
import { SynchronizedChart } from "./SynchronizedChart";
import { SeriesCache } from "../seriesCache";
import { SeasonalityTables } from "./SeasonalityTables";
import { financialSummaryOrder, summaryLabel } from "../financialSummary";
import { DetailedEquityExport } from "./DetailedEquityExport";
import { Empty, ErrorNotice, Loading } from "./common";
import { DeleteConfirmationDialog } from "./DeleteConfirmationDialog";
const statusLabels = {
  queued: "Na fila",
  running: "Em andamento",
  completed: "Concluído",
  failed: "Falhou",
};
const emptyIndicators: Indicator[] = [];
const emptyEquity: Equity[] = [];
const emptyEvents: TradeEvent[] = [];

function runCreatedAt(run: Run) {
  const timestamp = Date.parse(run.created_at ?? "");
  return Number.isFinite(timestamp) ? timestamp : 0;
}

// Keep only complete, successful reads, scoped to the open session.
async function cachedSeries<T>(
  cache: SeriesCache<T>,
  key: string,
  signal: AbortSignal,
  load: () => Promise<T>,
): Promise<T> {
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const data = await load();
  if (!signal.aborted) {
    cache.set(key, data);
  }
  return data;
}
export function FinancialSummary({
  summary,
  drawdownInterval,
}: {
  summary: Summary;
  drawdownInterval?: string;
}) {
  return (
    <dl>
      {financialSummaryOrder(summary).map((key) => (
        <div className="metric" key={key}>
          <dt>{summaryLabel(key, drawdownInterval)}</dt>
          <dd
            className={
              ["return_pct", "realized_pnl", "unrealized_pnl"].includes(key)
                ? String(summary[key]).startsWith("-")
                  ? "negative"
                  : "accent"
                : ""
            }
          >
            {key.endsWith("_pct")
              ? formatPercent(summary[key])
              : format(summary[key])}
            {summary[key] != null
              ? key.endsWith("_pct")
                ? "%"
                : typeof summary[key] === "number" ||
                    key === "final_position_qty"
                  ? ""
                  : " USDT"
              : ""}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function SessionDetail({
  id,
  runId,
  navigate,
}: {
  id: string;
  runId: string | null;
  navigate: (path: string) => void;
}) {
  const query = useQuery(
    async (signal) => {
      const session = await request<Session>(`/sessions/${resource(id)}`, {
        signal,
      });
      const [dataset, catalog, runs, candles] = await Promise.all([
        request<Dataset>(`/datasets/${resource(session.dataset_id)}`, {
          signal,
        }),
        request<StrategyCatalog>("/strategies", { signal }),
        allPages<Run>(`/sessions/${resource(id)}/runs`, signal, (r) => r.id),
        allPages<Candle>(
          `/datasets/${resource(session.dataset_id)}/candles?limit=1000`,
          signal,
          (c) => String(c.open_time_ms),
        ),
      ]);
      const definitions = await strategyDefinitions(
        catalog.items,
        strategyReferences(runs),
        signal,
        catalog.aliases,
      );
      return {
        session,
        dataset,
        strategies: definitions,
        runs,
        candles: candles.sort((a, b) => a.open_time_ms - b.open_time_ms),
      };
    },
    [id],
  );
  const navigation = useMemo(() => new ChartNavigation(), [id]);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [expandedRuns, setExpandedRuns] = useState<string>();
  const comparisonDetailsPrefix = useId();
  const selectedId =
    runId && !deletedIds.includes(runId)
      ? runId
      : query.data?.runs.find((r) => !deletedIds.includes(r.id))?.id;
  const [run, setRun] = useState<Run>();
  const {
    secondaryWindow,
    setSecondaryWindow,
    processingSecondaryId,
    processingSecondaryInterval,
    secondaryDatasetId,
  } = useSecondaryChart(id, run?.id === selectedId ? run : undefined);
  const chartCache = useRef(
    new SeriesCache<Awaited<ReturnType<typeof loadChartSeries>>>(),
  );
  const eventCache = useRef(new SeriesCache<TradeEvent[]>(4 * 1024 * 1024));
  useEffect(() => {
    chartCache.current.clear();
    eventCache.current.clear();
  }, [id]);
  // Includes completion timestamps and metadata from the fresh run detail,
  // so a changed result cannot reuse the previous snapshot's series.
  const seriesCacheKey = useMemo(() => JSON.stringify(run), [run]);
  const [updatedRuns, setUpdatedRuns] = useState<Record<string, Run>>({});
  const [pollError, setPollError] = useState<unknown>();
  const [retry, setRetry] = useState(0);
  const [signals, setSignals] = useSessionViewState(id, "signals", true);
  const [fills, setFills] = useSessionViewState(id, "fills", true);
  const [operationsEnabled, setOperationsEnabled] = useSessionViewState(
    id,
    "operationsEnabled",
    true,
  );
  const [exportingId, setExportingId] = useState<string>();
  const [exportFormat, setExportFormat] = useState<
    "pdf" | AnalysisExportFormat
  >();
  const [exportError, setExportError] = useState<unknown>();
  const [deletingId, setDeletingId] = useState<string>();
  const [deleteTarget, setDeleteTarget] = useState<Run>();
  const [deleteError, setDeleteError] = useState<unknown>();
  const deleteController = useRef<AbortController>();
  useEffect(() => () => deleteController.current?.abort(), []);
  const exportController = useRef<AbortController>();
  const chartTimeWindow = useRef<TimeWindowRange>();
  const volumeEnabled = useRef(false);
  const onVolumeEnabledChange = useCallback((enabled: boolean) => {
    volumeEnabled.current = enabled;
  }, []);
  const retrospectiveOverlays = useRef(false);
  const onRetrospectiveOverlaysChange = useCallback((enabled: boolean) => {
    retrospectiveOverlays.current = enabled;
  }, []);
  const latestPitchforkOnly = useRef(false);
  const onLatestPitchforkOnlyChange = useCallback((enabled: boolean) => {
    latestPitchforkOnly.current = enabled;
  }, []);
  const onTimeWindowChange = useCallback(
    (range: TimeWindowRange | undefined) => {
      chartTimeWindow.current = range;
      setSecondaryWindow(range);
    },
    [],
  );
  useEffect(() => {
    setExportingId(undefined);
    setExportError(undefined);
    return () => exportController.current?.abort();
  }, [id]);
  async function exportIndicators(result: Run, format: AnalysisExportFormat) {
    if (exportingId || deletingId) return;
    const controller = new AbortController();
    exportController.current = controller;
    setExportingId(result.id);
    setExportFormat(format);
    setExportError(undefined);
    try {
      const { downloadAnalysisExport } = await import("../analysisExport");
      await downloadAnalysisExport(result.id, format, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) setExportError(error);
    } finally {
      if (!controller.signal.aborted) {
        setExportingId(undefined);
        setExportFormat(undefined);
      }
    }
  }
  async function exportPdf(result: Run) {
    if (!query.data || exportingId) return;
    const { session, dataset } = query.data;
    const exportLatestPitchforkOnly = latestPitchforkOnly.current;
    const exportRetrospectiveOverlays = retrospectiveOverlays.current;
    const exportVolumeEnabled = volumeEnabled.current;
    const selectedTimeWindow = chartTimeWindow.current
      ? { ...chartTimeWindow.current }
      : undefined;
    const controller = new AbortController();
    exportController.current = controller;
    setExportingId(result.id);
    setExportFormat("pdf");
    setExportError(undefined);
    try {
      if (isAnalysis(result)) {
        const [{ loadAnalysisData }, { downloadRunPdf }] = await Promise.all([
          import("../analysisExport"),
          import("../runPdf"),
        ]);
        const [data, catalog] = await Promise.all([
          loadAnalysisData(result.id, controller.signal),
          request<{ items: IndicatorDefinition[] }>("/indicators", {
            signal: controller.signal,
          }),
        ]);
        if (data.run.session_id !== session.id)
          throw new Error("A análise não pertence a esta sessão.");
        const definitions = await indicatorDefinitions(
          catalog.items,
          analysisSelections(data.run).map((item) => item.indicator_id),
          controller.signal,
        );
        const window = analysisTimeWindow(data.run);
        const range = window
          ? `&from_ms=${window.first_open_time_ms}&to_ms=${window.last_open_time_ms + 1}`
          : "";
        const sourceCandles = await allPages<Candle>(
          `/datasets/${resource(data.dataset.id)}/candles?limit=1000${range}`,
          controller.signal,
        );
        const analysisSources = await loadAnalysisPdfSources(
          data.run,
          data.dataset,
          sourceCandles,
          controller.signal,
        );
        if (!controller.signal.aborted)
          downloadRunPdf({
            session,
            dataset: data.dataset,
            candles: sourceCandles,
            analysisSources,
            run: data.run,
            indicators: data.points,
            indicatorCatalog: definitions,
            selectedTimeWindow,
            latestPitchforkOnly: exportLatestPitchforkOnly,
            retrospectiveOverlays: exportRetrospectiveOverlays,
            volumeEnabled: exportVolumeEnabled,
            events: [],
            equity: [],
            strategyName: runStrategyName(data.run, query.data.strategies),
            strategies: query.data.strategies,
          });
        return;
      }
      const [execution, events, equity, indicators, { downloadRunPdf }] =
        await Promise.all([
          request<Run>(`/runs/${resource(result.id)}`, {
            signal: controller.signal,
          }),
          loadRunSeries(result.id, "events", controller.signal),
          loadRunSeries(result.id, "equity", controller.signal),
          loadRunSeries(result.id, "indicators", controller.signal),
          import("../runPdf"),
        ]);
      if (
        execution.id !== result.id ||
        execution.session_id !== session.id ||
        isAnalysis(execution)
      )
        throw new Error("O backtest não corresponde à sessão selecionada.");
      const sourceDataset = await request<Dataset>(
        `/datasets/${resource(execution.dataset_snapshot?.id ?? dataset.id)}`,
        { signal: controller.signal },
      );
      const [sourceCandles, secondary] = await Promise.all([
        allPages<Candle>(
          `/datasets/${resource(sourceDataset.id)}/candles?limit=1000`,
          controller.signal,
        ),
        execution.policy?.secondary_dataset_id &&
        execution.policy.secondary_interval
          ? (async () => {
              const dataset = await request<Dataset>(
                `/datasets/${resource(execution.policy!.secondary_dataset_id!)}`,
                { signal: controller.signal },
              );
              const candles = await allPages<Candle>(
                `/datasets/${resource(dataset.id)}/candles?limit=1000`,
                controller.signal,
              );
              return { dataset, candles };
            })()
          : Promise.resolve(undefined),
      ]);
      if (!controller.signal.aborted)
        downloadRunPdf({
          session,
          dataset: sourceDataset,
          candles: sourceCandles,
          secondary,
          indicators,
          selectedTimeWindow,
          latestPitchforkOnly: exportLatestPitchforkOnly,
          retrospectiveOverlays: exportRetrospectiveOverlays,
          volumeEnabled: exportVolumeEnabled,
          run: execution,
          events,
          equity,
          strategyName: runStrategyName(execution, query.data.strategies),
          strategies: query.data.strategies,
        });
    } catch (error) {
      if (!controller.signal.aborted) setExportError(error);
    } finally {
      if (!controller.signal.aborted) setExportingId(undefined);
    }
  }
  useEffect(() => {
    setRun(undefined);
    setPollError(undefined);
    if (!selectedId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await request<Run>(`/runs/${resource(selectedId!)}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (result.session_id !== id)
          throw new Error("O processamento pertence a outra sessão.");
        setRun(result);
        setUpdatedRuns((previous) => ({ ...previous, [result.id]: result }));
        if (result.status === "queued" || result.status === "running")
          timer = setTimeout(poll, 1000);
      } catch (error) {
        if (!controller.signal.aborted) setPollError(error);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [selectedId, id, retry]);
  const series = useQuery<{
    runId?: string;
    indicators: Indicator[];
    equity: Equity[];
  }>(
    (signal) =>
      run?.id === selectedId && run?.status === "completed"
        ? cachedSeries(chartCache.current, seriesCacheKey, signal, () =>
            loadChartSeries(run.id, signal),
          )
        : Promise.resolve({ runId: undefined, indicators: [], equity: [] }),
    [selectedId, run?.id, run?.status, seriesCacheKey],
  );
  const eventSeries = useQuery(
    async (signal) => {
      if (run?.id !== selectedId || run?.status !== "completed")
        return emptyEvents;
      return cachedSeries(
        eventCache.current,
        seriesCacheKey,
        signal,
        async () => {
          const events = await loadRunSeries(run.id, "events", signal);
          return events.sort(
            (a, b) => a.open_time_ms - b.open_time_ms || a.seq - b.seq,
          );
        },
      );
    },
    [selectedId, run?.id, run?.status, seriesCacheKey],
  );
  const name = (r: Run) =>
    `${runStrategyName(r, query.data?.strategies)} · ${r.strategy_id}`;
  function select(next: string) {
    navigate(
      `/sessions/${encodeURIComponent(id)}?run=${encodeURIComponent(next)}`,
    );
  }
  const runsById = new Map((query.data?.runs ?? []).map((r) => [r.id, r]));
  Object.values(updatedRuns).forEach((r) => {
    if (r.session_id === id) runsById.set(r.id, r);
  });
  const runs = Array.from(runsById.values()).filter(
    (r) => !deletedIds.includes(r.id),
  );
  const hasRuns = runs.length > 0;
  const selectedRun =
    run?.id === selectedId
      ? run
      : runs.find((result) => result.id === selectedId);
  const showFinancialSummary = hasRuns && !isAnalysis(selectedRun);
  // Candles belong to the session and arrive before the selected run's series.
  // Check the result's identity too: query state resets in an effect after selection.
  const chartLoading = Boolean(
    selectedId &&
      !pollError &&
      (run?.id !== selectedId ||
        (run?.status === "completed" &&
          (series.loading ||
            (!series.error && series.data?.runId !== selectedId)))),
  );
  const completedRuns = runs
    .filter((r) => r.status === "completed" && (r.summary || isAnalysis(r)))
    .sort((a, b) => runCreatedAt(b) - runCreatedAt(a));
  const parameterEntries = (r: Run, includeIdentifiers = true) => [
    ...secondaryParameterEntries(r, {
      includeDatasetId: includeIdentifiers,
    }).map(([label, value]) => `${label}: ${value}`),
    ...runAuxiliaryFiles(r).map(([label, filename]) => `${label}: ${filename}`),
    ...runParameters(r)
      .filter(([key]) => !isAuxiliaryParameter(key))
      .map(
        ([k, v]) =>
          `${runParameterLabel(r, k, query.data?.strategies ?? [])}: ${format(runParameterValue(r, k, v, query.data?.strategies ?? []))}`,
      ),
  ];
  const parametersText = (r: Run) => parameterEntries(r, false).join(" · ");
  const comparisonSort = useTableSort(
    completedRuns,
    {
      strategy: name,
      parameters: parametersText,
      equity: (r) => (r.summary ? Number(r.summary.final_equity) : undefined),
      return: (r) => (r.summary ? Number(r.summary.return_pct) : undefined),
      fees: (r) => (r.summary ? Number(r.summary.total_fees) : undefined),
      drawdown: (r) =>
        r.summary ? Number(r.summary.max_drawdown_pct) : undefined,
    },
    undefined,
    undefined,
    {
      storageKey: `session-runs:${id}`,
      getId: (r) => r.id,
      newItemsFirst: true,
    },
  );
  if (query.loading) return <Loading />;
  if (query.error)
    return <ErrorNotice error={query.error} retry={query.retry} />;
  if (!query.data) return null;
  const { session, dataset } = query.data;
  async function deleteRun(result: Run) {
    if (deletingId || exportingId) return;
    const controller = new AbortController();
    deleteController.current = controller;
    setDeletingId(result.id);
    setDeleteError(undefined);
    try {
      await api.deleteRun(result.id, controller.signal);
      if (controller.signal.aborted) return;
      chartCache.current.clear();
      eventCache.current.clear();
      setDeletedIds((previous) => [...previous, result.id]);
      setDeleteTarget(undefined);
      if (selectedId === result.id) {
        const next = runs.find((r) => r.id !== result.id);
        navigate(
          `/sessions/${encodeURIComponent(id)}${next ? `?run=${encodeURIComponent(next.id)}` : ""}`,
        );
      }
    } catch (error) {
      if (!controller.signal.aborted) setDeleteError(error);
    } finally {
      if (!controller.signal.aborted) setDeletingId(undefined);
    }
  }
  return (
    <>
      {deleteTarget && (
        <DeleteConfirmationDialog
          targetId={deleteTarget.id}
          targetName={name(deleteTarget)}
          title="Excluir processamento?"
          description="Os resultados e o relatório deste processamento serão removidos permanentemente. Esta ação não pode ser desfeita."
          confirmLabel="Excluir processamento"
          busy={deletingId != null}
          error={deleteError}
          onCancel={() => setDeleteTarget(undefined)}
          onConfirm={() => void deleteRun(deleteTarget)}
        />
      )}
      <header>
        <div>
          <a className="breadcrumb" href="#/sessions">
            <Icon name="back" />
            Sessões › Detalhe da sessão
          </a>
          <h1>{session.name}</h1>
          <p className="muted">
            {dataset.base_asset}/{dataset.quote_asset} · {dataset.interval} ·{" "}
            {dataset.candle_count} candles · {utc(dataset.first_open_time_ms)} —{" "}
            {utc(dataset.last_open_time_ms)}
          </p>
        </div>
        <button
          className="primary"
          onClick={() =>
            navigate(`/sessions/${encodeURIComponent(id)}/runs/new`)
          }
        >
          <Icon name="run" />
          Novo processamento
        </button>
      </header>
      <div
        className={
          showFinancialSummary ? "detail-grid" : "detail-grid detail-grid-full"
        }
      >
        <section className="chart-column">
          {pollError != null ? (
            <ErrorNotice
              error={pollError}
              retry={() => setRetry((n) => n + 1)}
            />
          ) : selectedId && !run ? (
            <Loading />
          ) : null}
          {run && run.status !== "completed" && (
            <p className="run-status" role="status">
              <span className={"status " + run.status}>
                <Icon
                  name={
                    run.status === "queued"
                      ? "pending"
                      : run.status === "running"
                        ? "loading"
                        : "failure"
                  }
                  spin={run.status === "running"}
                />
                {statusLabels[run.status]}
              </span>{" "}
              {run.id}
              {run.status === "running" || run.status === "queued"
                ? " · Acompanhando automaticamente…"
                : ""}
            </p>
          )}
          {isAnalysis(run) &&
            run?.diagnostics?.map((code) => (
              <p className="muted" key={code}>
                {code.startsWith("MOCK_PRICE_TARGET:")
                  ? "Demonstração de Price Target: dados simulados para teste. Não representam consenso real de mercado."
                  : code.startsWith("MOCK_OPEN_INTEREST:")
                    ? "Fonte de demonstração de Open Interest. Consulte a origem para distinguir dados simulados de reproduções históricas. Não consulta o provedor em tempo real."
                    : `Sem valores válidos para ${code.replace("NO_VALID_VALUES:", "")}: verifique o aquecimento e as condições dos dados.`}
              </p>
            ))}
          {run?.error && (
            <ErrorNotice
              error={
                new Error(
                  run.error.error.message +
                    " " +
                    JSON.stringify(run.error.error.details),
                )
              }
            />
          )}
          {series.error && (
            <ErrorNotice
              error={
                new Error(
                  `Não foi possível carregar os indicadores e o patrimônio. ${series.error.message}`,
                )
              }
              retry={series.retry}
            />
          )}
          <div className="session-chart-stack">
            <div className="panel chart-panel">
              {!query.data.candles.length ? (
                <Empty>Nenhum candle disponível.</Empty>
              ) : (
                <SynchronizedChart
                  key={id}
                  loading={chartLoading}
                  chartProps={{
                    dataset: query.data.dataset,
                    sessionId: id,
                    navigation,
                    candles: query.data.candles,
                    indicators: series.data?.indicators ?? emptyIndicators,
                    events: eventSeries.data ?? emptyEvents,
                    equity: series.data?.equity ?? emptyEquity,
                    run,
                    feeRate: query.data.session.fee_rate,
                    signals,
                    signalsOnSecondary: !!secondaryDatasetId,
                    operationsEnabled,
                    onOperationsEnabledChange: setOperationsEnabled,
                    fills,
                    onTimeWindowChange,
                    onLatestPitchforkOnlyChange,
                    onRetrospectiveOverlaysChange,
                    onVolumeEnabledChange,
                    onSignalsChange: hasRuns ? setSignals : undefined,
                    onFillsChange: hasRuns ? setFills : undefined,
                  }}
                />
              )}
            </div>
            {secondaryDatasetId && (
              <section
                className="panel secondary-chart-panel"
                aria-label="Gráfico secundário"
              >
                <div id="secondary-chart">
                  <Suspense
                    fallback={
                      <div
                        className="secondary-chart-plot"
                        style={{ height: 300 }}
                      >
                        <Loading />
                      </div>
                    }
                  >
                    <SecondaryChart
                      datasetId={secondaryDatasetId}
                      interval={processingSecondaryInterval!}
                      main={query.data.dataset}
                      events={eventSeries.data ?? emptyEvents}
                      navigation={navigation}
                      window={secondaryWindow}
                      showSignals={operationsEnabled && signals}
                      showFills={operationsEnabled && fills}
                      feeRate={query.data.session.fee_rate}
                      preciseExecutions={!!processingSecondaryId}
                    />
                  </Suspense>
                </div>
              </section>
            )}
            {!chartLoading && run && run.id === selectedId && (
              <AnalysisSourceCharts
                key={run.id}
                run={run}
                main={dataset}
                navigation={navigation}
                window={secondaryWindow}
              />
            )}
          </div>
          {!chartLoading && !series.loading && !series.error && (
            <SeasonalityTables
              run={run}
              points={series.data?.indicators ?? []}
            />
          )}
          {!runs.length && (
            <Empty>
              Nenhum processamento. Inicie uma estratégia para visualizar os
              resultados.
            </Empty>
          )}
        </section>
        {showFinancialSummary && (
          <aside className="results-column">
            <section className="panel">
              <h2>
                <Icon name="money" />
                Resumo financeiro
              </h2>
              {run?.summary ? (
                <>
                  <FinancialSummary
                    summary={run.summary}
                    drawdownInterval={run.policy?.secondary_interval}
                  />
                  {run.policy?.secondary_interval && (
                    <p className="muted">
                      O drawdown considera fechamentos de{" "}
                      {run.policy.secondary_interval}. A curva do gráfico usa
                      fechamentos de{" "}
                      {run.dataset_snapshot?.interval ?? "candles principais"} e
                      pode ocultar oscilações intermediárias.
                    </p>
                  )}
                  {run.policy?.secondary_detailed_equity ===
                    "equity_secondary" && (
                    <DetailedEquityExport key={run.id} run={run} />
                  )}
                </>
              ) : (
                <Empty>
                  O resumo estará disponível após a conclusão do processamento.
                </Empty>
              )}
            </section>
          </aside>
        )}
      </div>
      {run?.strategy_id === "PAIRS_TRADING@1" && (
        <p className="panel muted">
          Carteira simulada com BTC comprado e dívida em ETH. O caixa inclui o
          valor bloqueado da venda de ETH; a posição final e o patrimônio
          consideram as duas pernas. As quantidades de cada ativo aparecem nos
          indicadores e no histórico.
        </p>
      )}
      {completedRuns.length > 0 && (
        <section className="panel">
          <h2
            className="comparison-heading"
            aria-label="Comparar processamentos"
          >
            <span>
              <Icon name="compare" />
              Comparar processamentos
            </span>
            <span
              className="comparison-count"
              aria-label={`Total de processamentos cadastrados: ${runs.length.toLocaleString("pt-BR")}`}
              title="Total de processamentos cadastrados"
            >
              {runs.length.toLocaleString("pt-BR")}
            </span>
          </h2>
          {exportError != null && <ErrorNotice error={exportError} />}
          <div className="table-wrap responsive-list-wrap">
            <table className="comparison-table stable-list-table">
              <colgroup>
                {(completedRuns.some(isAnalysis)
                  ? [20, 19, 10, 8, 9, 9, 25]
                  : [21, 22, 11, 9, 9, 10, 18]
                ).map((width, index) => (
                  <col key={index} style={{ width: `${width}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr>
                  <SortableHeader {...comparisonSort.header("strategy")}>
                    Estratégia / versão
                  </SortableHeader>
                  <SortableHeader {...comparisonSort.header("parameters")}>
                    Parâmetros
                  </SortableHeader>
                  <SortableHeader {...comparisonSort.header("equity")}>
                    Patrimônio final
                  </SortableHeader>
                  <SortableHeader {...comparisonSort.header("return")}>
                    Retorno
                  </SortableHeader>
                  <SortableHeader {...comparisonSort.header("fees")}>
                    Taxas
                  </SortableHeader>
                  <SortableHeader {...comparisonSort.header("drawdown")}>
                    Drawdown
                  </SortableHeader>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {comparisonSort.items.map((r) => {
                  const open = expandedRuns === r.id;
                  const detailId = `${comparisonDetailsPrefix}-${encodeURIComponent(r.id)}`;
                  return (
                    <Fragment key={r.id}>
                      <tr
                        {...comparisonSort.rowProps(r.id)}
                        className={[
                          r.id === selectedId ? "selected" : "",
                          open ? "list-row-expanded" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        <td data-label="Estratégia / versão">
                          <RowDragHandle
                            {...comparisonSort.handleProps(r.id)}
                          />
                          <button
                            className="text-button"
                            onClick={() => select(r.id)}
                          >
                            <Icon
                              name={r.id === selectedId ? "check" : "run"}
                            />
                            {name(r)}
                            <small>{r.id}</small>
                          </button>
                        </td>
                        <td data-label="Parâmetros" className="parameters-cell">
                          <span
                            className="comparison-parameters-preview"
                            title={`Parâmetros do processamento\n\n${parameterEntries(
                              r,
                            )
                              .map((entry) => `• ${entry}`)
                              .join("\n")}`}
                          >
                            {parametersText(r)}
                          </span>
                        </td>
                        {isAnalysis(r) ? (
                          <>
                            <td data-label="Patrimônio final">Não se aplica</td>
                            <td data-label="Retorno">—</td>
                            <td data-label="Taxas">—</td>
                            <td data-label="Drawdown">—</td>
                          </>
                        ) : (
                          <>
                            <td
                              data-label="Patrimônio final"
                              title={`${format(r.summary!.final_equity)} USDT`}
                            >
                              {format(
                                Number(r.summary!.final_equity).toFixed(2),
                              )}{" "}
                              USDT
                            </td>
                            <td
                              data-label="Retorno"
                              title={`${format(r.summary!.return_pct)}%`}
                            >
                              {formatPercent(r.summary!.return_pct)}%
                            </td>
                            <td
                              data-label="Taxas"
                              title={`${format(r.summary!.total_fees)} USDT`}
                            >
                              {format(Number(r.summary!.total_fees).toFixed(2))}{" "}
                              USDT
                            </td>
                            <td
                              data-label="Drawdown"
                              title={`${format(r.summary!.max_drawdown_pct)}%`}
                            >
                              {formatPercent(r.summary!.max_drawdown_pct)}%
                            </td>
                          </>
                        )}
                        <td data-label="Ações">
                          <div className="actions table-row-actions">
                            <IconButton
                              className="table-row-action details-toggle"
                              aria-expanded={open}
                              aria-controls={open ? detailId : undefined}
                              aria-label={`${open ? "Ocultar" : "Ver"} detalhes do processamento ${r.id}`}
                              onClick={() =>
                                setExpandedRuns((current) =>
                                  current === r.id ? undefined : r.id,
                                )
                              }
                              label={open ? "Ocultar detalhes" : "Ver detalhes"}
                              icon={open ? "collapse" : "expand"}
                            />
                            <div
                              className="run-export-actions"
                              role="group"
                              aria-label="Exportar relatório"
                            >
                              <button
                                type="button"
                                disabled={
                                  exportingId != null || deletingId != null
                                }
                                onClick={() => void exportPdf(r)}
                                aria-label={
                                  exportingId === r.id && exportFormat === "pdf"
                                    ? "Gerando PDF…"
                                    : "Exportar PDF"
                                }
                                title="Exportar PDF"
                              >
                                <Icon
                                  name={
                                    exportingId === r.id &&
                                    exportFormat === "pdf"
                                      ? "loading"
                                      : "pdf"
                                  }
                                  spin={
                                    exportingId === r.id &&
                                    exportFormat === "pdf"
                                  }
                                  standalone
                                />
                              </button>
                              {isAnalysis(r) &&
                                (["csv", "json"] as const).map((format) => (
                                  <button
                                    key={format}
                                    type="button"
                                    disabled={
                                      exportingId != null || deletingId != null
                                    }
                                    onClick={() =>
                                      void exportIndicators(r, format)
                                    }
                                    aria-label={
                                      exportingId === r.id &&
                                      exportFormat === format
                                        ? `Exportando ${format.toUpperCase()}…`
                                        : `Exportar ${format.toUpperCase()}`
                                    }
                                    title={`Exportar ${format.toUpperCase()}`}
                                  >
                                    <Icon
                                      name={
                                        exportingId === r.id &&
                                        exportFormat === format
                                          ? "loading"
                                          : format
                                      }
                                      spin={
                                        exportingId === r.id &&
                                        exportFormat === format
                                      }
                                      standalone
                                    />
                                  </button>
                                ))}
                            </div>
                            <IconButton
                              type="button"
                              className="negative"
                              disabled={
                                deletingId != null || exportingId != null
                              }
                              onClick={() => {
                                setDeleteError(undefined);
                                setDeleteTarget(r);
                              }}
                              label={
                                deletingId === r.id ? "Excluindo…" : "Excluir"
                              }
                              icon={deletingId === r.id ? "loading" : "delete"}
                              spin={deletingId === r.id}
                            />
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr className="event-history-detail list-detail-row">
                          <td colSpan={7} id={detailId}>
                            <ListDetails
                              headingId={`${detailId}-heading`}
                              title={`Detalhes de ${r.strategy_id}`}
                              subtitle={
                                r.policy?.secondary_interval
                                  ? `Sinais em ${r.policy.secondary_interval} · Principal em ${r.dataset_snapshot?.interval ?? dataset.interval}`
                                  : `Candles de ${r.dataset_snapshot?.interval ?? dataset.interval}`
                              }
                              identifier={r.id}
                            >
                              <RunInputDetails
                                run={r}
                                session={query.data!.session}
                                dataset={query.data!.dataset}
                                strategies={query.data!.strategies}
                              />
                            </ListDetails>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {selectedId &&
        run?.id === selectedId &&
        !eventSeries.loading &&
        (eventSeries.error || Boolean(eventSeries.data?.length)) && (
          <section className="panel">
            <h2>
              <Icon name="history" />
              Histórico de sinais e execuções
            </h2>
            <p className="muted">
              A âncora identifica o candle. A disponibilidade do sinal e o
              preenchimento seguem seus próprios horários.
            </p>
            {eventSeries.error ? (
              <ErrorNotice
                error={
                  new Error(
                    `Não foi possível carregar os sinais e as execuções. ${eventSeries.error.message}`,
                  )
                }
                retry={eventSeries.retry}
              />
            ) : (
              <EventHistory
                key={selectedId}
                events={eventSeries.data ?? []}
                initialCash={run.summary?.initial_cash}
                feeRate={query.data.session.fee_rate}
                primaryInterval={
                  run.dataset_snapshot?.interval ?? dataset.interval
                }
                secondaryInterval={processingSecondaryInterval}
              />
            )}
          </section>
        )}
    </>
  );
}
