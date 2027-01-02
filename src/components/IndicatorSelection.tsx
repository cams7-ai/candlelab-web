import { StrategyPicker } from "./StrategyPicker";
import { Icon } from "./Icon";
import { priceTargetMock } from "../priceTargetMock";
import type { Dataset, IndicatorDefinition } from "../types";
import { DatasetSources } from "./DatasetSources";
import { listExternalSources } from "../externalSourceApi";
import { ExternalObservationSources } from "./ExternalObservationSources";
import {
  isExternalObservationSource,
  type ExternalObservationSource,
} from "../externalObservationSources";
import { useEffect, useId, useRef, useState } from "react";
import { request } from "../api";
import { indicatorDefinitions } from "../indicatorDefinitions";
import { useQuery } from "../hooks";
import {
  parseStringList,
  type IndicatorSelection as Selection,
} from "../analysis";
import type { Strategy } from "../types";
import { parameterLabel, parameterValue } from "../utils";
import { Loading, ErrorNotice } from "./common";
import { ParameterSelect } from "./ParameterSelect";
import {
  INTRABAR_IDS,
  isMinuteSource,
  intrabarIntervalIssue,
} from "../indicatorSources";

export type { IndicatorDefinition } from "../types";
const indicatorReplacements: Record<string, string[]> = {
  "RETURN_CORRELATION@1": ["CORRELATION@2"],
  "MA_RIBBON@1": ["MA_RIBBON@2"],
  "ANCHORED_VWAP@1": ["ANCHORED_VWAP@3", "ANCHORED_VWAP@2"],
  "ANCHORED_VWAP@2": ["ANCHORED_VWAP@3"],
  "VWAP@1": ["ANCHORED_VWAP@3"],
  "VWAP_PERIODIC@1": ["ANCHORED_VWAP@3"],
  "PIVOTS_STANDARD@1": ["PIVOTS_STANDARD@2"],
  "DAILY_TWAP@1": ["TWAP@2"],
  "EMA@1": ["EMA@3"],
  "EMA@2": ["EMA@3"],
  "MACD@1": ["MACD@3"],
  "MACD@2": ["MACD@3"],
  "DONCHIAN@1": ["DONCHIAN@3"],
  "DONCHIAN@2": ["DONCHIAN@3"],
  "TECHNICAL_RATINGS_MA@1": ["TECHNICAL_RATINGS@3"],
  "TECHNICAL_RATINGS@2": ["TECHNICAL_RATINGS@3"],
};
const dmiDescription =
  "Reúne os itens 016 — Average directional index (ADX) e 127 — Índice de movimento direcional (DMI) do relatório. Para ADX, selecione apenas ADX; para DMI, selecione +DI, −DI e ADX. ATR é uma saída auxiliar de volatilidade.";
const dmiOutputLabels: Record<string, string> = {
  plus_di: "+DI · Direção positiva",
  minus_di: "−DI · Direção negativa",
  adx: "ADX · Intensidade da tendência",
  atr: "ATR · Volatilidade",
};
export function IndicatorSelection({
  value,
  onChange,
  disabled,
  interval,
  dataset,
  onImportingChange,
  datasetSources = {},
  onDatasetSources,
  requireProfileSource = false,
  timeWindowName,
}: {
  value: Selection[];
  onChange: (next: Selection[]) => void;
  disabled: boolean;
  interval?: string;
  requireProfileSource?: boolean;
  timeWindowName?: string;
  dataset?: Dataset;
  datasetSources?: Record<string, Record<string, string>>;
  onDatasetSources?: (sources: Record<string, Record<string, string>>) => void;
  onImportingChange?: (importing: boolean) => void;
}) {
  const query = useQuery(
    (signal) =>
      request<{ items: IndicatorDefinition[] }>("/indicators", { signal }),
    [],
  );
  const hasExternalSources = value.some((item) =>
    isExternalObservationSource(item.indicator_id),
  );
  const externalSources = useQuery(
    (signal) =>
      hasExternalSources ? listExternalSources(signal) : Promise.resolve([]),
    [hasExternalSources],
  );
  const [selected, setSelected] = useState("");
  const [observationSources, setObservationSources] = useState<
    ExternalObservationSource[]
  >([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const indicatorLabel = useId();
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string>();
  const importRevision = useRef(0);
  useEffect(
    () => () => {
      importRevision.current++;
      onImportingChange?.(false);
    },
    [onImportingChange],
  );
  const items = query.data?.items ?? [];
  const missingIds = JSON.stringify(
    [...new Set(value.map((item) => item.indicator_id))]
      .filter((id) => !items.some((item) => item.id === id))
      .sort(),
  );
  const compatibility = useQuery(
    (signal) =>
      query.data
        ? indicatorDefinitions(
            query.data.items,
            JSON.parse(missingIds) as string[],
            signal,
          )
        : Promise.resolve([] as IndicatorDefinition[]),
    [query.data, missingIds],
  );
  const definitions = compatibility.data ?? items;
  // Keep legacy definitions for saved selections, but offer the superset for
  // new analyses. Fall back to @1 when connected to an older API.
  const availableIds = new Set(items.map((item) => item.id));
  const selectableItems = items.filter((item) => {
    const replacement = indicatorReplacements[item.id];
    return !replacement?.some((id) => availableIds.has(id));
  });
  const current = items.find((i) => i.id === selected);
  const incompatible =
    !isMinuteSource(current?.id ?? "") &&
    !!current?.required_interval &&
    current.required_interval !== interval;
  function add() {
    if (
      !current ||
      incompatible ||
      intrabarIntervalIssue(current.id, interval) ||
      value.length >= 8
    )
      return;
    let n = 1;
    while (value.some((s) => s.key === `indicador_${n}`)) n++;
    onChange([
      ...value,
      {
        key: `indicador_${n}`,
        indicator_id: current.id,
        parameters: {
          ...current.defaults,
          ...(current.id === "OPEN_INTEREST@1" && dataset
            ? { contract_symbol: dataset.symbol }
            : {}),
          ...(INTRABAR_IDS.includes(current.id) && interval === "5m"
            ? { aggregate_minutes: 5 }
            : {}),
        },
      },
    ]);
    setSelected("");
  }
  return (
    <section className="indicator-builder" aria-label="Indicadores da análise">
      <h3>Análise independente</h3>
      <p>
        Selecione de 1 a 8 indicadores. Cada seleção mantém sua versão e seus
        parâmetros. Os valores ficam disponíveis no fechamento de cada candle,
        sem gerar ordens.
      </p>
      {compatibility.error && (
        <ErrorNotice error={compatibility.error} retry={compatibility.retry} />
      )}
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={query.retry} />
      ) : (
        <fieldset
          className="indicator-builder-fields"
          disabled={
            disabled ||
            importing ||
            compatibility.loading ||
            !!compatibility.error
          }
        >
          <div className="indicator-add-panel">
            <div className="indicator-add-heading">
              <h4>Novo indicador</h4>
              <p className="muted">Escolha no catálogo e adicione à análise.</p>
            </div>
            <div className="indicator-add-controls">
              <div className="run-strategy-field">
                <span className="sr-only" id={indicatorLabel}>
                  Indicador a adicionar
                </span>
                <button
                  type="button"
                  className="run-strategy-trigger"
                  aria-label="Selecionar indicador"
                  aria-describedby={indicatorLabel}
                  aria-haspopup="dialog"
                  aria-expanded={pickerOpen}
                  disabled={!selectableItems.length}
                  onClick={() => setPickerOpen(true)}
                >
                  <span>
                    <strong>{current?.name ?? "Selecione um indicador"}</strong>
                    {current && <small className="muted">{current.id}</small>}
                  </span>
                  <span className="run-strategy-change">
                    <Icon name="search" />
                    Escolher
                  </span>
                </button>
              </div>
              <button
                type="button"
                className="primary indicator-add-button"
                onClick={add}
                disabled={
                  !current ||
                  incompatible ||
                  !!intrabarIntervalIssue(current.id, interval) ||
                  value.length >= 8
                }
              >
                <Icon name="add" />
                Adicionar indicador
              </button>
            </div>
            {incompatible && (
              <p role="alert">
                Este indicador exige candles de {current?.required_interval}.
                Crie uma sessão com um conjunto desse intervalo.
              </p>
            )}
            {value.length >= 8 && (
              <p className="muted">
                Limite de 8 indicadores atingido. Remova um para adicionar
                outro.
              </p>
            )}
          </div>
          {pickerOpen && !disabled && !importing && (
            <StrategyPicker
              mode="single"
              entity="indicator"
              strategies={selectableItems.map((item) => ({
                ...item,
                rules: `${item.id === "DMI@1" ? `${dmiDescription} ` : ""}Saídas: ${item.outputs.join(", ")}.${isMinuteSource(item.id) ? " Cálculo com fonte de 1m; aceita dataset auxiliar do mesmo ativo." : item.required_interval ? ` Intervalo necessário: ${item.required_interval}.` : ""}`,
              }))}
              selectedId={current?.id}
              unavailable={Object.fromEntries(
                items
                  .filter(
                    (item) =>
                      !!intrabarIntervalIssue(item.id, interval) ||
                      (!isMinuteSource(item.id) &&
                        item.required_interval &&
                        item.required_interval !== interval),
                  )
                  .map((item) => [
                    item.id,
                    intrabarIntervalIssue(item.id, interval) ??
                      `Este indicador exige candles de ${item.required_interval}. Crie uma sessão com um conjunto desse intervalo.`,
                  ]),
              )}
              onSelect={(item) => setSelected(item.id)}
              onClose={() => setPickerOpen(false)}
            />
          )}
          <div className="indicator-selected-heading">
            <h4>
              Indicadores adicionados{" "}
              <span className="indicator-count">{value.length}/8</span>
            </h4>
            <p className="muted">
              Ajuste os parâmetros e escolha as séries que deseja exibir. Você
              pode repetir um indicador com períodos diferentes.
            </p>
          </div>
          {value.length === 0 && (
            <div className="indicator-empty">
              Nenhum indicador adicionado. Escolha um no catálogo acima para
              começar.
            </div>
          )}
          {importError && <p role="alert">{importError}</p>}
          {importing && <p role="status">Importando dados auxiliares…</p>}
          {value.map((s, index) => {
            const definition = definitions.find((i) => i.id === s.indicator_id);
            const breadth = s.indicator_id.startsWith("BREADTH_");
            const external = isExternalObservationSource(s.indicator_id);
            const correlation = [
              "RETURN_CORRELATION@1",
              "CORRELATION@2",
            ].includes(s.indicator_id);
            const ParametersContainer = breadth ? "details" : "div";
            return (
              <fieldset
                className="indicator-config-card"
                key={s.key}
                aria-label={`${definition?.name ?? s.indicator_id} (${s.key})`}
              >
                <div className="indicator-card-heading">
                  <div>
                    <h4>{definition?.name ?? s.indicator_id}</h4>
                    <p className="muted">
                      {s.indicator_id} <span aria-hidden="true">·</span> {s.key}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="indicator-remove-button"
                    aria-label={`Remover ${s.key}`}
                    onClick={() =>
                      onChange(value.filter((_, i) => i !== index))
                    }
                  >
                    <Icon name="delete" /> Remover
                  </button>
                </div>
                {s.indicator_id === "DMI@1" && (
                  <p className="muted">{dmiDescription}</p>
                )}
                {external &&
                  definition?.parameters_schema.properties.snapshot_json && (
                    <ExternalObservationSources
                      study={s.key}
                      indicatorId={s.indicator_id}
                      parameters={s.parameters}
                      dataset={dataset}
                      schema={
                        definition.parameters_schema.properties.snapshot_json
                      }
                      sources={[
                        ...observationSources,
                        ...(externalSources.data ?? []).filter(
                          (item) =>
                            !observationSources.some(
                              (loaded) => loaded.id === item.id,
                            ),
                        ),
                      ]}
                      libraryError={externalSources.error}
                      libraryLoading={externalSources.loading}
                      onRefresh={externalSources.retry}
                      onBusyChange={(busy) => {
                        setImporting(busy);
                        onImportingChange?.(busy);
                      }}
                      onImport={(source) =>
                        setObservationSources((items) => {
                          return [
                            source,
                            ...items.filter((item) => item.id !== source.id),
                          ];
                        })
                      }
                      onChange={(parameters) =>
                        onChange(
                          value.map((item) =>
                            item.key === s.key ? { ...item, parameters } : item,
                          ),
                        )
                      }
                    />
                  )}
                {s.indicator_id === "ANALYST_PRICE_TARGET@1" && (
                  <div>
                    <p className="muted">
                      O exemplo é fictício e serve somente para testar
                      publicação, horizonte e apresentação. Não contém consenso
                      real.
                    </p>
                    <button
                      type="button"
                      disabled={disabled || !dataset}
                      onClick={() =>
                        dataset &&
                        onChange(
                          value.map((item) =>
                            item.key === s.key
                              ? {
                                  ...item,
                                  parameters: {
                                    ...item.parameters,
                                    ...priceTargetMock(dataset),
                                  },
                                }
                              : item,
                          ),
                        )
                      }
                    >
                      Usar dados de demonstração · {s.key}
                    </button>
                    {String(s.parameters.source ?? "").startsWith("MOCK") && (
                      <p role="status">
                        Demonstração ativa: dados simulados para teste. Não
                        representam consenso real de mercado.
                      </p>
                    )}
                  </div>
                )}
                {(["RETURN_CORRELATION@1", "CORRELATION@2"].includes(
                  s.indicator_id,
                ) ||
                  s.indicator_id.startsWith("BREADTH_") ||
                  isMinuteSource(s.indicator_id)) && (
                  <DatasetSources
                    study={s.key}
                    indicatorId={s.indicator_id}
                    parameters={s.parameters}
                    interval={interval}
                    dataset={dataset}
                    timeWindowName={timeWindowName}
                    requireSource={
                      requireProfileSource &&
                      s.indicator_id === "PRIOR_DAY_VOLUME_PROFILE@1"
                    }
                    value={datasetSources[s.key]}
                    onChange={(sources) => {
                      const next = { ...datasetSources };
                      if (Object.keys(sources).length) next[s.key] = sources;
                      else delete next[s.key];
                      onDatasetSources?.(next);
                      if (
                        Object.keys(sources).length &&
                        !isMinuteSource(s.indicator_id)
                      )
                        onChange(
                          value.map((item) =>
                            item.key === s.key
                              ? {
                                  ...item,
                                  parameters: {
                                    ...item.parameters,
                                    [[
                                      "RETURN_CORRELATION@1",
                                      "CORRELATION@2",
                                    ].includes(s.indicator_id)
                                      ? "comparison_json"
                                      : "snapshot_json"]: "[]",
                                  },
                                }
                              : item,
                          ),
                        );
                    }}
                  />
                )}
                <ParametersContainer
                  className={breadth ? "breadth-manual-parameters" : undefined}
                >
                  {breadth && (
                    <>
                      <summary>Configurações do indicador</summary>
                      <p className="muted">
                        As observações são geradas automaticamente a partir das
                        fontes de candles. Selecione uma fonte para cada ativo
                        do universo para iniciar o processamento.
                      </p>
                    </>
                  )}
                  {!breadth &&
                    definition &&
                    Object.keys(definition.parameters_schema.properties)
                      .length > 0 && (
                      <h5 className="indicator-section-label">Parâmetros</h5>
                    )}
                  <div className="field-grid indicator-parameter-grid">
                    {definition &&
                      Object.entries(definition.parameters_schema.properties)
                        .filter(
                          ([key]) => !(breadth && key === "snapshot_json"),
                        )
                        .sort(([a], [b]) => {
                          const manualKey = correlation
                            ? "comparison_json"
                            : external
                              ? "snapshot_json"
                              : undefined;
                          return (
                            Number(a === manualKey) - Number(b === manualKey)
                          );
                        })
                        .map(([key, schema]) => {
                          if (breadth && key === "universe_json") {
                            return (
                              <div
                                key={key}
                                role="group"
                                aria-label={`${s.key} · Ativos do universo`}
                              >
                                <strong>Ativos do universo</strong>
                                <p>
                                  {parseStringList(
                                    s.parameters.universe_json,
                                  ).join(", ")}
                                </p>
                              </div>
                            );
                          }
                          const label = parameterLabel(
                            key,
                            definition as Strategy,
                          );
                          const update = (v: string) => {
                            if (
                              ["comparison_symbol", "universe_json"].includes(
                                key,
                              ) &&
                              datasetSources[s.key]
                            ) {
                              const next = { ...datasetSources };
                              delete next[s.key];
                              onDatasetSources?.(next);
                            }
                            onChange(
                              value.map((item, i) =>
                                i === index
                                  ? {
                                      ...item,
                                      parameters: {
                                        ...item.parameters,
                                        ...(external &&
                                        [
                                          "contract_symbol",
                                          "quote_currency",
                                        ].includes(key)
                                          ? { snapshot_json: "[]" }
                                          : {}),
                                        [key]: v,
                                      },
                                    }
                                  : item,
                              ),
                            );
                          };
                          const fieldId = `${s.key}-${key}`;
                          const manualComparison =
                            (correlation && key === "comparison_json") ||
                            (external && key === "snapshot_json");
                          const FieldContainer = manualComparison
                            ? "details"
                            : "div";
                          return (
                            <FieldContainer
                              key={key}
                              className={
                                manualComparison
                                  ? "correlation-manual-parameters"
                                  : undefined
                              }
                            >
                              {manualComparison && (
                                <>
                                  <summary>
                                    {external
                                      ? "Configurações avançadas e observações manuais"
                                      : "Configurações avançadas e fechamentos manuais"}
                                  </summary>
                                  <p className="muted">
                                    {external
                                      ? "Edite as observações manualmente ou use Carregar fonte para importar um arquivo validado."
                                      : "Informe uma observação por candle da sessão, com open_time_ms, close_time_ms e close. Para usar este JSON, deixe a fonte de comparação sem vínculo."}
                                  </p>
                                </>
                              )}
                              <label htmlFor={fieldId}>{label}</label>
                              {schema.enum ? (
                                <ParameterSelect
                                  schema={schema}
                                  label={`${s.key} · ${label}`}
                                  value={String(s.parameters[key] ?? "")}
                                  onChange={update}
                                />
                              ) : schema.contentMediaType ===
                                "application/json" ? (
                                <>
                                  <input
                                    type="file"
                                    accept=".json,application/json"
                                    aria-label={`Importar ${s.key} · ${label}`}
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      if (!file) return;
                                      const revision = ++importRevision.current;
                                      setImporting(true);
                                      onImportingChange?.(true);
                                      setImportError(undefined);
                                      try {
                                        if (file.size > 8 * 1024 * 1024)
                                          throw new Error(
                                            "Arquivo de comparação excede 8 MiB.",
                                          );
                                        const raw = await file.text();
                                        if (revision !== importRevision.current)
                                          return;
                                        parameterValue(raw, schema);
                                        update(raw);
                                      } catch (error) {
                                        if (revision === importRevision.current)
                                          setImportError(
                                            error instanceof Error
                                              ? error.message
                                              : "Falha ao importar comparação.",
                                          );
                                      } finally {
                                        if (
                                          revision === importRevision.current
                                        ) {
                                          setImporting(false);
                                          onImportingChange?.(false);
                                        }
                                      }
                                    }}
                                  />
                                  <textarea
                                    id={fieldId}
                                    aria-label={`${s.key} · ${label}`}
                                    required
                                    rows={5}
                                    maxLength={schema.maxLength}
                                    value={String(s.parameters[key] ?? "")}
                                    onChange={(e) => update(e.target.value)}
                                  />
                                </>
                              ) : (
                                <input
                                  id={fieldId}
                                  aria-label={`${s.key} · ${label}`}
                                  required
                                  inputMode={
                                    schema.contentMediaType === "text/plain"
                                      ? "text"
                                      : schema.type === "integer"
                                        ? "numeric"
                                        : "decimal"
                                  }
                                  value={String(s.parameters[key] ?? "")}
                                  onChange={(e) => update(e.target.value)}
                                />
                              )}
                              {schema.description && (
                                <p className="muted">{schema.description}</p>
                              )}
                            </FieldContainer>
                          );
                        })}
                  </div>
                </ParametersContainer>
                <fieldset className="indicator-outputs">
                  <legend>
                    Séries exibidas{" "}
                    <span className="muted">
                      ({(s.outputs ?? definition?.outputs ?? []).length}/
                      {definition?.outputs.length ?? 0})
                    </span>
                  </legend>
                  <div className="indicator-output-options">
                    {definition?.outputs.map((output) => (
                      <label key={output} className="toggle">
                        <input
                          type="checkbox"
                          aria-label={`Saída ${output} de ${s.key}`}
                          checked={(s.outputs ?? definition.outputs).includes(
                            output,
                          )}
                          onChange={(event) => {
                            const chosen = new Set(
                              s.outputs ?? definition.outputs,
                            );
                            if (event.target.checked) chosen.add(output);
                            else chosen.delete(output);
                            const outputs = definition.outputs.filter((key) =>
                              chosen.has(key),
                            );
                            onChange(
                              value.map((item, i) =>
                                i === index
                                  ? {
                                      ...item,
                                      outputs:
                                        outputs.length ===
                                        definition.outputs.length
                                          ? undefined
                                          : outputs,
                                    }
                                  : item,
                              ),
                            );
                          }}
                        />
                        <span>
                          {s.indicator_id === "DMI@1"
                            ? (dmiOutputLabels[output] ?? output)
                            : output}
                        </span>
                      </label>
                    ))}
                  </div>
                  {s.outputs?.length === 0 && (
                    <p role="alert">
                      Selecione ao menos uma saída para {s.key}.
                    </p>
                  )}
                </fieldset>
              </fieldset>
            );
          })}
        </fieldset>
      )}
    </section>
  );
}
