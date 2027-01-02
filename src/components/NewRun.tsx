import { DailyLossNotice } from "./DailyLossNotice";
import { SecondarySignalSettings } from "./SecondarySignalSettings";
import type { SecondarySignals } from "../secondarySignals";
import {
  validateStrategyCoverage,
  hasStrategyObservationSource,
} from "../strategyObservations";
import { StrategyObservationSources } from "./StrategyObservationSources";
import {
  canonicalStrategies,
  strategyDefinitions,
  strategyReferences,
  type StrategyCatalog,
} from "../strategyDefinitions";
import { externalObservationIssue } from "../externalObservationSources";
import { indicatorDefinitions } from "../indicatorDefinitions";
import { ExistingRunDialog } from "./ExistingRunDialog";
import { configurationKey, matchesRunConfiguration } from "../runConfiguration";
import type { RunRequest } from "../api";
import { ExecutionSettings } from "./ExecutionSettings";
import type { ExecutionProfile } from "../execution";
import {
  IndicatorSelection,
  type IndicatorDefinition,
} from "./IndicatorSelection";
import type { IndicatorSelection as AnalysisSelection } from "../analysis";
import { PRIOR_DAY_PROFILE, datasetForTimeWindow } from "../profileSource";
import { ParameterSelect } from "./ParameterSelect";
import { Icon } from "./Icon";
import {
  isMinuteSource,
  intrabarIntervalIssue,
  breadthSourceIssue,
  breadthDatasetSources,
  correlationSourceIssue,
} from "../indicatorSources";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, request, resource } from "../api";
import { strategyRole, strategyWorkspacePath } from "../strategies";
import { useQuery } from "../hooks";
import type {
  CombinationDefinition,
  Dataset,
  Run,
  Session,
  Strategy,
} from "../types";
import {
  format,
  parameterLabel,
  parameterValue,
  rateToPercent,
  utc,
} from "../utils";
import { normalizeCombination, missingRankingSource } from "../combinations";
import { useSourceActivity } from "../hooks";
import { RunCombinationParameters } from "./RunCombinationParameters";
import { CombinationSummary } from "./CombinationSummary";
import { StrategyPicker } from "./StrategyPicker";
import { Empty, ErrorNotice, Loading } from "./common";
export function NewRun({
  id,
  navigate,
  combinationId,
}: {
  id: string;
  combinationId?: string | null;
  navigate: (path: string) => void;
}) {
  const query = useQuery(
    async (signal) => {
      const [session, catalog] = await Promise.all([
        request<Session>(`/sessions/${resource(id)}`, { signal }),
        request<StrategyCatalog>("/strategies", { signal }),
      ]);
      const dataset = await request<Dataset>(
        `/datasets/${resource(session.dataset_id)}`,
        { signal },
      );
      return {
        catalog: catalog.items,
        aliases: catalog.aliases,
        session,
        dataset,
        strategies: canonicalStrategies(catalog.items).filter(
          (s) => !s.composition_role || s.composition_role === "signal",
        ),
      };
    },
    [id],
  );
  const returnTo = `/sessions/${encodeURIComponent(id)}/runs/new`;
  const combinations = useQuery((signal) => api.combinations(signal), []);
  const compatibility = useQuery(
    (signal) =>
      query.data
        ? strategyDefinitions(
            query.data.catalog,
            strategyReferences(combinations.data ?? []),
            signal,
            query.data.aliases,
          )
        : Promise.resolve([] as Strategy[]),
    [query.data, combinations.data],
  );
  const published = query.data?.catalog ?? [];
  const definitions = [
    ...published,
    ...(compatibility.data ?? []).filter(
      (item) => !published.some((current) => current.id === item.id),
    ),
  ];
  const [mode, setMode] = useState<"strategy" | "combination" | "analysis">(
    combinationId ? "combination" : "strategy",
  );
  const [selectedCombination, setSelectedCombination] = useState(
    combinationId ?? "",
  );
  const runnable =
    combinations.data?.filter(
      (item) =>
        item.kind !== "strategy" ||
        definitions.some((strategy) => strategy.id === item.strategy_id),
    ) ?? [];
  const combination = runnable.find((item) => item.id === selectedCombination);
  const [combinationDraft, setCombinationDraft] =
    useState<CombinationDefinition>();
  const [datasetSources, setDatasetSources] = useState<
    Record<string, Record<string, string>>
  >({});
  const [analysisIndicators, setAnalysisIndicators] = useState<
    AnalysisSelection[]
  >([]);
  const hasProfile = analysisIndicators.some(
    (item) => item.indicator_id === PRIOR_DAY_PROFILE,
  );
  const [timeWindowId, setTimeWindowId] = useState("");
  const windows = useQuery(
    (signal) =>
      hasProfile ? api.timeWindows(id, signal) : Promise.resolve([]),
    [id, hasProfile],
  );
  const selectedWindow = hasProfile
    ? windows.data?.find((window) => window.id === timeWindowId)
    : undefined;
  const analysisDataset =
    selectedWindow && query.data
      ? datasetForTimeWindow(query.data.dataset, selectedWindow)
      : query.data?.dataset;
  const invalidWindow =
    hasProfile &&
    !!timeWindowId &&
    (windows.loading || !!windows.error || !selectedWindow || !analysisDataset);
  const analysisSources = Object.fromEntries(
    analysisIndicators
      .map((item) => [
        item.key,
        breadthDatasetSources(
          item.indicator_id,
          item.parameters,
          analysisDataset,
          datasetSources[item.key],
        ),
      ])
      .filter(([, sources]) => Object.keys(sources).length),
  ) as Record<string, Record<string, string>>;
  const missingAnalysisSources =
    invalidWindow ||
    analysisIndicators.some(
      (item) =>
        !!externalObservationIssue(
          item.indicator_id,
          item.parameters,
          analysisDataset,
        ) ||
        !!correlationSourceIssue(
          item.indicator_id,
          item.parameters,
          analysisSources[item.key],
        ) ||
        !!breadthSourceIssue(
          item.indicator_id,
          item.parameters,
          analysisSources[item.key],
        ) ||
        !!intrabarIntervalIssue(
          item.indicator_id,
          query.data?.dataset.interval,
          Number(item.parameters.aggregate_minutes ?? 60),
        ) ||
        (isMinuteSource(item.indicator_id) &&
          (query.data?.dataset.interval !== "1m" ||
            (item.indicator_id === PRIOR_DAY_PROFILE && !!selectedWindow)) &&
          !analysisSources[item.key]?.[query.data?.dataset.symbol ?? ""]),
    );
  const [strategyId, setStrategyId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savedPickerOpen, setSavedPickerOpen] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [auxiliaryFilename, setAuxiliaryFilename] = useState<string>();
  const [execution, setExecution] = useState<ExecutionProfile>();
  const [secondarySignals, setSecondarySignals] = useState<SecondarySignals>();
  const processingSecondarySignals =
    mode !== "analysis" ? secondarySignals : undefined;
  const [quarterly, setQuarterly] = useState(false);
  const quarterRequest = useRef({ signature: "", key: crypto.randomUUID() });
  const [importing, setImporting] = useState(false);
  const combinationSourceActivity = useSourceActivity();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController>();
  const submitting = useRef(false);
  const runRequest = useRef({ signature: "", key: crypto.randomUUID() });
  const [existing, setExisting] = useState<{
    run: Run;
    body: RunRequest;
    key: string;
  }>();
  const importRevision = useRef(0);
  useEffect(() => () => active.current?.abort(), []);
  const strategy =
    definitions.find((s) => s.id === strategyId) ?? query.data?.strategies[0];
  useEffect(
    () => () => {
      importRevision.current += 1;
    },
    [],
  );
  function change(id: string) {
    importRevision.current += 1;
    setStrategyId(id);
    setValues({});
    setAuxiliaryFilename(undefined);
    setImporting(false);
    setError(undefined);
  }
  let missingObservationSource = false;
  if (
    mode === "strategy" &&
    strategy &&
    hasStrategyObservationSource(strategy.id) &&
    query.data
  ) {
    try {
      validateStrategyCoverage(
        values.auxiliary_json ?? "[]",
        query.data.dataset,
        strategy.id,
      );
    } catch {
      missingObservationSource = true;
    }
  }
  const missingCombinationSource =
    mode === "combination" && query.data && combination
      ? missingRankingSource(
          combinationDraft ?? combination,
          query.data.dataset,
        )
      : false;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      submitting.current ||
      existing ||
      busy ||
      importing ||
      combinationSourceActivity.busy ||
      missingObservationSource ||
      missingCombinationSource ||
      (mode === "analysis"
        ? missingAnalysisSources ||
          !analysisIndicators.length ||
          analysisIndicators.some((item) => item.outputs?.length === 0)
        : mode === "strategy"
          ? !strategy
          : !combination)
    )
      return;
    submitting.current = true;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      if (mode === "analysis") {
        const catalog = await request<{ items: IndicatorDefinition[] }>(
          "/indicators",
          { signal: controller.signal },
        );
        const definitions = await indicatorDefinitions(
          catalog.items,
          analysisIndicators.map((item) => item.indicator_id),
          controller.signal,
        );
        const normalized = analysisIndicators.map((item) => {
          const definition = definitions.find(
            (i) => i.id === item.indicator_id,
          );
          if (!definition)
            throw new Error("Indicador indisponível. Selecione novamente.");
          if (
            !isMinuteSource(item.indicator_id) &&
            definition.required_interval &&
            definition.required_interval !== query.data?.dataset.interval
          )
            throw new Error(
              `Este indicador exige candles de ${definition.required_interval}. Crie uma sessão com esse intervalo.`,
            );
          if (isMinuteSource(item.indicator_id) && missingAnalysisSources)
            throw new Error(
              "Selecione uma fonte auxiliar de 1m do mesmo ativo com a cobertura e agregação necessárias ao indicador.",
            );
          const observationIssue = externalObservationIssue(
            item.indicator_id,
            item.parameters,
            analysisDataset,
          );
          if (observationIssue) throw new Error(observationIssue);
          return {
            ...item,
            parameters: Object.fromEntries(
              Object.entries(definition.parameters_schema.properties).map(
                ([key, schema]) => [
                  key,
                  analysisSources[item.key] &&
                  (key === "comparison_json" || key === "snapshot_json")
                    ? "[]"
                    : parameterValue(
                        String(
                          item.parameters[key] ??
                            definition.defaults[key] ??
                            "",
                        ),
                        schema,
                      ),
                ],
              ),
            ),
          };
        });
        const run = await api.createAnalysis(
          id,
          normalized,
          controller.signal,
          Object.fromEntries(
            Object.entries(analysisSources).filter(([key]) =>
              normalized.some((item) => item.key === key),
            ),
          ),
          selectedWindow?.id,
        );
        if (!controller.signal.aborted)
          navigate(
            `/sessions/${encodeURIComponent(id)}?run=${encodeURIComponent(run.id)}`,
          );
        return;
      }
      const parameters =
        mode === "combination"
          ? {}
          : Object.fromEntries(
              Object.entries(strategy!.parameters_schema.properties).map(
                ([key, schema]) => [
                  key,
                  parameterValue(
                    values[key] ??
                      String(strategy!.defaults[key] ?? schema.default ?? ""),
                    schema,
                  ),
                ],
              ),
            );
      let savedRun:
        | { combination_id: string }
        | {
            strategy_id: string;
            parameters: Record<string, string | number>;
            auxiliary_filename?: string | null;
          } = { combination_id: combination?.id ?? "" };
      if (mode === "combination" && combinationDraft) {
        const definition = normalizeCombination(combinationDraft, definitions);
        const original = normalizeCombination(combination!, definitions);
        if (JSON.stringify(definition) !== JSON.stringify(original)) {
          savedRun =
            definition.kind === "custom"
              ? {
                  strategy_id: "CUSTOM_COMBINATION@1",
                  parameters: { definition_json: JSON.stringify(definition) },
                }
              : {
                  strategy_id: definition.strategy_id!,
                  parameters: definition.parameters,
                  ...(definition.auxiliary_filename
                    ? { auxiliary_filename: definition.auxiliary_filename }
                    : {}),
                };
        }
      }
      const body = {
        ...(mode === "combination"
          ? savedRun
          : {
              strategy_id: strategy!.id,
              parameters,
              ...(auxiliaryFilename
                ? { auxiliary_filename: auxiliaryFilename }
                : {}),
            }),
        ...(execution ? { execution } : {}),
        ...(processingSecondarySignals
          ? { secondary_signals: processingSecondarySignals }
          : {}),
      };
      if (quarterly) {
        const signature = JSON.stringify({ id, body });
        if (quarterRequest.current.signature !== signature)
          quarterRequest.current = { signature, key: crypto.randomUUID() };
        const result = await api.createQuarterly(
          id,
          body,
          quarterRequest.current.key,
          controller.signal,
        );
        if (!controller.signal.aborted) {
          const first = result.items[0];
          navigate(
            first
              ? `/sessions/${encodeURIComponent(first.session_id)}?run=${encodeURIComponent(first.run.id)}`
              : "/sessions",
          );
        }
        return;
      }
      const signature = configurationKey({ id, body });
      if (runRequest.current.signature !== signature)
        runRequest.current = { signature, key: crypto.randomUUID() };
      const previous = await api.sessionRuns(id, controller.signal);
      if (controller.signal.aborted) return;
      const matches = previous.filter((run) =>
        matchesRunConfiguration(
          run,
          body,
          query.data!.session,
          query.data!.dataset,
          definitions,
          combinations.data ?? [],
        ),
      );
      const match =
        matches.find((run) => run.status === "completed") ?? matches[0];
      if (match) {
        setExisting({ run: match, body, key: crypto.randomUUID() });
        return;
      }
      const run = await api.createRun(
        id,
        body,
        controller.signal,
        runRequest.current.key,
      );
      if (!controller.signal.aborted)
        navigate(
          `/sessions/${encodeURIComponent(id)}?run=${encodeURIComponent(run.id)}`,
        );
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      submitting.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  async function repeatRun() {
    if (!existing || submitting.current) return;
    submitting.current = true;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    try {
      const run = await api.createRun(
        id,
        existing.body,
        controller.signal,
        existing.key,
      );
      if (!controller.signal.aborted)
        navigate(
          `/sessions/${encodeURIComponent(id)}?run=${encodeURIComponent(run.id)}`,
        );
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      submitting.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      {existing && (
        <ExistingRunDialog
          busy={busy}
          error={error}
          onClose={() => {
            setExisting(undefined);
            setError(undefined);
          }}
          onOpen={() =>
            navigate(
              `/sessions/${encodeURIComponent(id)}?run=${encodeURIComponent(existing.run.id)}`,
            )
          }
          onRepeat={() => void repeatRun()}
        />
      )}
      <header>
        <div>
          <h1>Novo processamento</h1>
          <p className="muted">
            Execute uma estratégia, um cadastro salvo ou uma análise
            independente de indicadores.
          </p>
        </div>
      </header>
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={query.retry} />
      ) : (
        query.data && (
          <div className="two-columns">
            <form className="panel form" onSubmit={submit}>
              <h2>Dados do processamento</h2>
              <fieldset className="processing-mode" disabled={busy}>
                <legend>Usar no processamento</legend>
                {(["strategy", "combination", "analysis"] as const).map(
                  (value) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="processing-mode"
                        value={value}
                        checked={mode === value}
                        onChange={() => {
                          change(strategy?.id ?? "");
                          setMode(value);
                        }}
                      />
                      <span>
                        <strong>
                          {value === "analysis"
                            ? "Análise de indicadores"
                            : value === "strategy"
                              ? "Estratégia do catálogo"
                              : "Configuração ou combinação salva"}
                        </strong>
                        <small className="muted">
                          {value === "analysis"
                            ? "Visualize indicadores sem executar compras ou vendas."
                            : value === "strategy"
                              ? "Defina os parâmetros para esta execução."
                              : "Use ou ajuste os parâmetros de um cadastro existente."}
                        </small>
                      </span>
                    </label>
                  ),
                )}
              </fieldset>
              <p>
                <a href={`#${strategyWorkspacePath({ returnTo })}`}>
                  <Icon name="catalog" />
                  Consultar estratégias e configurações
                </a>
                {" · "}
                <a
                  href={`#${strategyWorkspacePath({ tab: "combinations", returnTo })}`}
                >
                  <Icon name="combination" />
                  Cadastrar ou gerenciar combinações
                </a>
              </p>
              {mode === "analysis" ? (
                <>
                  {hasProfile && (
                    <section
                      className="run-analysis-window"
                      aria-label="Janela de processamento"
                    >
                      <h3>
                        <Icon name="clock" />
                        Janela de processamento
                      </h3>
                      <label>
                        Período do processamento
                        <select
                          value={timeWindowId}
                          disabled={
                            busy ||
                            windows.loading ||
                            !!windows.error ||
                            !windows.data?.length
                          }
                          onChange={(event) => {
                            setTimeWindowId(event.target.value);
                            setDatasetSources({});
                          }}
                        >
                          <option value="">
                            Todo o histórico da sessão (padrão)
                          </option>
                          {windows.data?.map((window) => (
                            <option key={window.id} value={window.id}>
                              {window.name} · {utc(window.start_time_ms)} —{" "}
                              {utc(window.end_time_ms)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {windows.loading ? (
                        <p role="status">Carregando janelas salvas…</p>
                      ) : windows.error ? (
                        <>
                          <ErrorNotice
                            error={windows.error}
                            retry={windows.retry}
                          />
                          <p className="muted">
                            Sem selecionar uma janela, será usado todo o
                            histórico da sessão.
                          </p>
                        </>
                      ) : !windows.data?.length ? (
                        <p className="muted">
                          Nenhuma janela cadastrada. Será usado todo o histórico
                          da sessão.
                        </p>
                      ) : (
                        <p className="muted">
                          Opcional. A janela selecionada será aplicada a todos
                          os indicadores desta análise; o aquecimento começa no
                          recorte. As fontes de 1m devem cobrir os dias UTC
                          anteriores completos. Ao trocar o período, selecione
                          novamente as fontes.
                        </p>
                      )}
                      {selectedWindow && analysisDataset && (
                        <p role="status">
                          Janela: {selectedWindow.name} ·{" "}
                          {analysisDataset.candle_count.toLocaleString("pt-BR")}{" "}
                          candles · {utc(analysisDataset.first_open_time_ms)} —{" "}
                          {utc(analysisDataset.last_open_time_ms)} (UTC).
                        </p>
                      )}
                    </section>
                  )}
                  <IndicatorSelection
                    interval={query.data?.dataset.interval}
                    dataset={analysisDataset}
                    timeWindowName={selectedWindow?.name}
                    requireProfileSource={!!selectedWindow}
                    value={analysisIndicators}
                    onChange={(items) => {
                      if (
                        timeWindowId &&
                        !items.some(
                          (item) => item.indicator_id === PRIOR_DAY_PROFILE,
                        )
                      ) {
                        setTimeWindowId("");
                        setDatasetSources({});
                      }
                      setAnalysisIndicators(items);
                    }}
                    datasetSources={analysisSources}
                    onDatasetSources={setDatasetSources}
                    onImportingChange={setImporting}
                    disabled={busy || invalidWindow}
                  />
                </>
              ) : mode === "combination" ? (
                <>
                  {combinations.loading ? (
                    <Loading />
                  ) : combinations.error ? (
                    <ErrorNotice
                      error={combinations.error}
                      retry={combinations.retry}
                    />
                  ) : (
                    <>
                      <div className="run-strategy-field">
                        <span id="run-saved-label">
                          Configuração ou combinação salva
                        </span>
                        <button
                          type="button"
                          className="run-strategy-trigger"
                          aria-label="Selecionar configuração ou combinação"
                          aria-describedby="run-saved-label"
                          aria-haspopup="dialog"
                          aria-expanded={savedPickerOpen}
                          disabled={busy || !runnable.length}
                          onClick={() => setSavedPickerOpen(true)}
                        >
                          <span>
                            <strong>
                              {combination?.name ??
                                "Selecione uma configuração ou combinação"}
                            </strong>
                            {combination && (
                              <small className="muted">
                                {combination.kind === "custom"
                                  ? "Combinação livre"
                                  : combination.kind === "preset"
                                    ? "Receita"
                                    : "Configuração personalizada"}
                              </small>
                            )}
                          </span>
                          <span className="run-strategy-change">
                            <Icon name="search" />
                            {combination ? "Alterar" : "Selecionar"}
                          </span>
                        </button>
                      </div>
                      {!runnable.length && (
                        <Empty>
                          Nenhuma configuração ou combinação disponível. Crie
                          uma configuração nos detalhes de uma estratégia ou
                          cadastre uma combinação para continuar.
                        </Empty>
                      )}
                      {selectedCombination && !combination && (
                        <p role="alert">
                          O cadastro selecionado não está disponível. Escolha
                          outra configuração ou combinação.
                        </p>
                      )}
                      {combination && (
                        <>
                          <p className="muted">
                            Ajuste os parâmetros para esta execução. O cadastro
                            salvo e os processamentos anteriores permanecem
                            inalterados.
                          </p>
                          {combinationDraft ? (
                            <fieldset
                              className="combination-fields"
                              disabled={busy || combinationSourceActivity.busy}
                            >
                              <RunCombinationParameters
                                definition={combinationDraft}
                                dataset={query.data.dataset}
                                onSourceBusyChange={
                                  combinationSourceActivity.onBusyChange
                                }
                                strategies={definitions}
                                onChange={setCombinationDraft}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setCombinationDraft(undefined);
                                  setError(undefined);
                                }}
                              >
                                Restaurar parâmetros salvos
                              </button>
                              <details>
                                <summary>Ver resumo da execução</summary>
                                <CombinationSummary
                                  combination={combinationDraft}
                                  strategies={definitions}
                                />
                              </details>
                            </fieldset>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  setCombinationDraft(
                                    structuredClone(combination),
                                  )
                                }
                              >
                                <Icon name="settings" />
                                Editar parâmetros para esta execução
                              </button>
                              <CombinationSummary
                                key={combination.id}
                                combination={combination}
                                strategies={definitions}
                              />
                            </>
                          )}
                        </>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  <div className="run-strategy-field">
                    <span id="run-strategy-label">Estratégia</span>
                    <button
                      type="button"
                      className="run-strategy-trigger"
                      aria-label="Selecionar estratégia"
                      aria-describedby="run-strategy-label"
                      aria-haspopup="dialog"
                      aria-expanded={pickerOpen}
                      disabled={busy || !query.data.strategies.length}
                      onClick={() => setPickerOpen(true)}
                    >
                      <span>
                        <strong>
                          {strategy?.name ?? "Selecione uma estratégia"}
                        </strong>
                        {strategy && (
                          <small className="muted">
                            {strategyRole(strategy)} · {strategy.id}
                          </small>
                        )}
                      </span>
                      <span className="run-strategy-change">
                        <Icon name="search" />
                        Alterar
                      </span>
                    </button>
                  </div>
                  {!strategy && (
                    <Empty>Nenhuma estratégia publicada no catálogo.</Empty>
                  )}
                  {strategy && (
                    <section aria-label="Regras da estratégia">
                      <p>
                        {strategy.category && (
                          <strong>
                            {strategy.category === "combination"
                              ? "Combinação publicada"
                              : strategy.category === "individual"
                                ? "Estratégia individual"
                                : "Estratégia clássica"}
                          </strong>
                        )}
                        {strategy.category && strategy.rules ? " · " : ""}
                        {strategy.rules}
                      </p>
                      {!!strategy.components?.length && (
                        <div>
                          <h3>Componentes da receita</h3>
                          <ul className="strategy-recipe-list">
                            {strategy.components.map((component) => (
                              <li key={component.strategy_id}>
                                <span>
                                  {query.data?.catalog.find(
                                    (item) => item.id === component.strategy_id,
                                  )?.name ?? component.strategy_id}
                                </span>
                                <span className="strategy-badge">
                                  {component.role === "filter"
                                    ? "Filtro de compra"
                                    : component.role === "exit"
                                      ? "Saída"
                                      : "Sinal"}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {strategy.limitations && (
                        <p className="muted">{strategy.limitations}</p>
                      )}
                      {!!strategy.required_data?.length && (
                        <p>
                          Dados auxiliares obrigatórios:{" "}
                          <code>{strategy.required_data.join(", ")}</code>. Uma
                          observação por <code>open_time_ms</code> do dataset,
                          sem lacunas. Preços e valores decimais como strings;
                          timestamps em milissegundos UTC. Quotes e previsões
                          representam o instante de abertura indicado.
                        </p>
                      )}
                    </section>
                  )}
                  {!!strategy?.required_data?.length &&
                    !hasStrategyObservationSource(strategy.id) && (
                      <p className="muted">
                        <a href="/auxiliares-sinteticos.json" download>
                          <Icon name="download" />
                          Baixar exemplo auxiliar sintético
                        </a>{" "}
                        (somente para os 40 candles do arquivo
                        candles-sinteticos.json; adapte aos timestamps do seu
                        dataset).
                      </p>
                    )}
                  {strategy &&
                    hasStrategyObservationSource(strategy.id) &&
                    query.data && (
                      <StrategyObservationSources
                        key={strategy!.id + query.data.dataset.id}
                        indicatorId={strategy.id}
                        rankingRocPeriod={Number(values.roc_period ?? 5)}
                        rankingLiquidityPeriod={Number(
                          values.volume_period ?? 20,
                        )}
                        dataset={query.data.dataset}
                        value={values.auxiliary_json ?? "[]"}
                        filename={auxiliaryFilename}
                        onBusyChange={setImporting}
                        onChange={(raw, name) => {
                          setValues((previous) => ({
                            ...previous,
                            auxiliary_json: raw,
                          }));
                          setAuxiliaryFilename(name);
                        }}
                      />
                    )}
                  <div className="field-grid">
                    {strategy &&
                      Object.entries(strategy!.parameters_schema.properties)
                        .filter(
                          ([key]) =>
                            !hasStrategyObservationSource(strategy.id) ||
                            key !== "auxiliary_json",
                        )
                        .map(([key, schema]) => (
                          <label key={key}>
                            {parameterLabel(key, strategy)}
                            {schema.enum ? (
                              <ParameterSelect
                                label={parameterLabel(key, strategy)}
                                schema={
                                  key === "end_policy" &&
                                  processingSecondarySignals
                                    ? {
                                        ...schema,
                                        "x-enum-labels": {
                                          ...schema["x-enum-labels"],
                                          liquidate:
                                            processingSecondarySignals.execute_on_secondary
                                              ? "Liquidar na última abertura secundária"
                                              : "Liquidar na última abertura principal",
                                        },
                                      }
                                    : schema
                                }
                                value={String(
                                  values[key] ??
                                    strategy.defaults[key] ??
                                    schema.default ??
                                    "",
                                )}
                                onChange={(value) =>
                                  setValues({ ...values, [key]: value })
                                }
                              />
                            ) : schema.contentMediaType ===
                              "application/json" ? (
                              <>
                                <input
                                  key={strategy.id}
                                  type="file"
                                  accept=".json,application/json"
                                  aria-label="Importar dados auxiliares JSON"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const revision = ++importRevision.current;
                                    setImporting(true);
                                    try {
                                      if (file.size > 8 * 1024 * 1024)
                                        throw new Error(
                                          "Arquivo auxiliar excede 8 MiB.",
                                        );
                                      const raw = await file.text();
                                      if (revision !== importRevision.current)
                                        return;
                                      parameterValue(raw, schema);
                                      setValues((previous) => ({
                                        ...previous,
                                        [key]: raw,
                                      }));
                                      setAuxiliaryFilename(file.name);
                                      setError(undefined);
                                    } catch (err) {
                                      if (revision === importRevision.current)
                                        setError(err);
                                    } finally {
                                      if (revision === importRevision.current)
                                        setImporting(false);
                                    }
                                  }}
                                />
                                {auxiliaryFilename && (
                                  <small className="muted auxiliary-filename">
                                    Arquivo carregado: {auxiliaryFilename}
                                  </small>
                                )}
                                <textarea
                                  required
                                  aria-label="Dados auxiliares JSON"
                                  rows={8}
                                  value={
                                    values[key] ??
                                    String(strategy.defaults[key] ?? "[]")
                                  }
                                  onChange={(e) => {
                                    importRevision.current += 1;
                                    setImporting(false);
                                    setValues({
                                      ...values,
                                      [key]: e.target.value,
                                    });
                                  }}
                                />
                              </>
                            ) : (
                              <input
                                required
                                inputMode={
                                  schema.type === "integer"
                                    ? "numeric"
                                    : "decimal"
                                }
                                value={
                                  values[key] ??
                                  String(
                                    strategy.defaults[key] ??
                                      schema.default ??
                                      "",
                                  )
                                }
                                onChange={(e) =>
                                  setValues({
                                    ...values,
                                    [key]: e.target.value,
                                  })
                                }
                              />
                            )}
                            <small className="muted">
                              {schema.contentMediaType === "application/json"
                                ? "Lista JSON · snapshot persistido no processamento"
                                : schema.enum
                                  ? "Opção"
                                  : schema.type === "integer"
                                    ? "Inteiro"
                                    : "Decimal"}
                              {schema.description
                                ? ` · ${schema.description}`
                                : ""}
                              {schema["x-min"] != null
                                ? ` · mínimo ${schema["x-min"]}`
                                : ""}
                              {schema["x-max"] != null
                                ? ` · máximo ${schema["x-max"]}`
                                : ""}
                              {schema.minimum != null
                                ? ` · mínimo ${schema.minimum}`
                                : ""}
                              {schema.maximum != null
                                ? ` · máximo ${schema.maximum}`
                                : ""}
                            </small>
                          </label>
                        ))}
                  </div>
                  {strategy?.parameters_schema.properties.daily_loss_pct && (
                    <DailyLossNotice />
                  )}
                </>
              )}
              {compatibility.error && (
                <ErrorNotice
                  error={compatibility.error}
                  retry={compatibility.retry}
                />
              )}
              {error != null && <ErrorNotice error={error} />}
              {mode !== "analysis" && (
                <SecondarySignalSettings
                  dataset={query.data.dataset}
                  value={secondarySignals}
                  warmupBars={
                    mode === "strategy" &&
                    strategy?.parameters_schema.properties.warmup_bars
                      ? Number(
                          values.warmup_bars ??
                            strategy.defaults.warmup_bars ??
                            0,
                        )
                      : undefined
                  }
                  disabled={busy}
                  onChange={(next) => {
                    setSecondarySignals(next);
                    if (next && execution?.intrabar_dataset_id) {
                      const profile = { ...execution };
                      delete profile.intrabar_dataset_id;
                      setExecution(profile);
                    }
                  }}
                />
              )}
              {mode !== "analysis" && (
                <ExecutionSettings
                  value={execution}
                  secondaryEnabled={!!processingSecondarySignals}
                  secondaryFast={
                    processingSecondarySignals?.execute_on_secondary === true
                  }
                  onChange={setExecution}
                  quarterly={quarterly}
                  onQuarterly={setQuarterly}
                  disabled={busy}
                  symbol={query.data.dataset.symbol}
                />
              )}
              {missingCombinationSource && (
                <p role="status">
                  A fonte de seleção por ranking deve cobrir todos os candles
                  desta sessão. Edite os parâmetros para selecionar uma fonte
                  compatível.
                </p>
              )}
              <footer className="actions">
                <button
                  type="button"
                  onClick={() =>
                    navigate("/sessions/" + encodeURIComponent(id))
                  }
                >
                  <Icon name="cancel" />
                  Cancelar
                </button>
                <button
                  className="primary"
                  aria-busy={
                    busy || importing || combinationSourceActivity.busy
                  }
                  disabled={
                    busy ||
                    importing ||
                    combinationSourceActivity.busy ||
                    missingObservationSource ||
                    missingCombinationSource ||
                    (mode === "combination" &&
                      (compatibility.loading || !!compatibility.error)) ||
                    (mode === "analysis"
                      ? missingAnalysisSources ||
                        !analysisIndicators.length ||
                        analysisIndicators.some(
                          (item) => item.outputs?.length === 0,
                        )
                      : mode === "strategy"
                        ? !strategy
                        : !combination)
                  }
                >
                  <Icon name={busy ? "loading" : "run"} spin={busy} />
                  {busy ? "Iniciando…" : "Iniciar processamento"}
                </button>
              </footer>
            </form>
            <aside className="panel">
              <h2>
                <Icon name="sessions" />
                Sessão selecionada
              </h2>
              <h3>{query.data.session.name}</h3>
              <p>
                {query.data.dataset.base_asset}/{query.data.dataset.quote_asset}{" "}
                · {query.data.dataset.interval}
              </p>
              <dl>
                <dt>Caixa inicial</dt>
                <dd>{format(query.data.session.initial_cash)} USDT</dd>
                <dt>Taxa por preenchimento</dt>
                <dd>{format(rateToPercent(query.data.session.fee_rate))}%</dd>
              </dl>
              <p className="muted">
                Cada processamento começa com o caixa inicial da sessão.
                Simulações incluem taxas da sessão; stops são observados no
                fechamento. Dados sintéticos do tutorial são exemplos didáticos
                e não garantem rentabilidade.
              </p>
            </aside>
          </div>
        )
      )}
      {savedPickerOpen && query.data && (
        <StrategyPicker
          mode="saved"
          strategies={definitions}
          combinations={runnable}
          selectedId={combination?.id}
          onClose={() => setSavedPickerOpen(false)}
          onSelect={(selected) => {
            if (selected.id !== combination?.id) setCombinationDraft(undefined);
            setSelectedCombination(selected.id);
            setError(undefined);
          }}
        />
      )}
      {pickerOpen && query.data && (
        <StrategyPicker
          mode="single"
          strategies={query.data.strategies}
          selectedId={strategy?.id}
          onClose={() => setPickerOpen(false)}
          onSelect={(selected) => {
            if (selected.id !== strategy?.id) change(selected.id);
          }}
        />
      )}
    </>
  );
}
