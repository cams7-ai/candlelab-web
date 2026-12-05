import { analysisSelections, analysisTimeWindow } from "../analysis";
import { request } from "../api";
import { useQuery } from "../hooks";
import type { Run } from "../types";
import { format, parameterDisplayValue, parameterLabel, utc } from "../utils";
import type { IndicatorDefinition } from "./IndicatorSelection";
import { AuxiliaryData } from "./AuxiliaryData";
import { Empty } from "./common";
import { isMinuteSource } from "../indicatorSources";

function profileSource(run: Run, key: string): string | undefined {
  try {
    const sources: unknown = JSON.parse(run.policy?.analysis_sources ?? "{}");
    if (!sources || typeof sources !== "object" || !(key in sources)) return;
    const bindings: unknown = (sources as Record<string, unknown>)[key];
    if (!bindings || typeof bindings !== "object") return;
    for (const source of Object.values(bindings)) {
      if (
        source &&
        typeof source === "object" &&
        typeof source.id === "string" &&
        typeof source.symbol === "string" &&
        source.interval === "1m"
      )
        return `${source.symbol} · 1m · ${source.id}`;
    }
  } catch {
    // Older analyses may have no source snapshot.
  }
}

function ParameterValue({ value }: { value: string | number }) {
  try {
    const parsed: unknown = JSON.parse(String(value));
    if (
      Array.isArray(parsed) &&
      parsed.every((item) => typeof item === "string")
    )
      return parsed.length ? (
        <ul className="effective-parameter-tags" aria-label="Valores">
          {parsed.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      ) : (
        <span>Nenhum</span>
      );
    if (parsed !== null && typeof parsed === "object")
      return (
        <pre className="effective-parameter-json">
          {JSON.stringify(parsed, null, 2)}
        </pre>
      );
  } catch {
    // Plain text and filenames are displayed as saved.
  }
  return (
    <>
      {typeof value === "number" || /^-?\d+(\.\d+)?$/.test(value)
        ? format(value)
        : value}
    </>
  );
}

const labels: Record<string, string> = {
  source: "Origem declarada",
  snapshot_json: "Fonte externa",
  comparison_json: "Comparação",
  universe_json: "Universo de ativos",
};

export function AnalysisEffectiveParameters({ run }: { run: Run }) {
  const catalog = useQuery(
    (signal) =>
      request<{ items: IndicatorDefinition[] }>("/indicators", { signal }),
    [],
  );
  const selections = analysisSelections(run);
  const window = analysisTimeWindow(run);
  if (!selections.length) return <Empty>Nenhum parâmetro disponível.</Empty>;
  return (
    <div className="effective-indicators">
      {window && (
        <section className="effective-indicator" aria-label="Janela processada">
          <h3>Período processado</h3>
          <dl className="effective-parameters">
            <div className="metric">
              <dt>Janela salva</dt>
              <dd>{window.name}</dd>
            </div>
            <div className="metric">
              <dt>Primeiro candle (UTC)</dt>
              <dd>{utc(window.first_open_time_ms)}</dd>
            </div>
            <div className="metric">
              <dt>Último candle (UTC)</dt>
              <dd>{utc(window.last_open_time_ms)}</dd>
            </div>
            <div className="metric">
              <dt>Candles processados</dt>
              <dd>{window.candle_count.toLocaleString("pt-BR")}</dd>
            </div>
          </dl>
        </section>
      )}
      {selections.map((selection) => {
        const indicator = catalog.data?.items.find(
          (item) => item.id === selection.indicator_id,
        );
        const prefix = `${selection.key}__`;
        const recordedOutputs = Object.keys(run.series_metadata ?? {})
          .filter((key) => key.startsWith(prefix))
          .map((key) => key.slice(prefix.length));
        const outputs =
          selection.outputs ??
          (recordedOutputs.length
            ? recordedOutputs
            : (indicator?.outputs ?? []));
        const source = isMinuteSource(selection.indicator_id)
          ? profileSource(run, selection.key)
          : undefined;
        return (
          <section
            className="effective-indicator"
            key={selection.key}
            aria-label={`Parâmetros de ${selection.key}`}
          >
            <header>
              <span className="muted effective-indicator-key">
                {selection.key}
              </span>
              <h3>{indicator?.name ?? selection.indicator_id}</h3>
              {indicator && (
                <code className="muted">{selection.indicator_id}</code>
              )}
            </header>
            <dl className="effective-parameters">
              {source && (
                <div className="metric">
                  <dt>Fonte de cálculo</dt>
                  <dd className="auxiliary-filename">{source}</dd>
                </div>
              )}
              {Object.entries(selection.parameters).map(([key, value]) => (
                <div className="metric" key={key}>
                  <dt>{labels[key] ?? parameterLabel(key, indicator)}</dt>
                  <dd>
                    {[
                      "snapshot_json",
                      "comparison_json",
                      "auxiliary_json",
                    ].includes(key) ? (
                      <AuxiliaryData value={value} summaryOnly />
                    ) : (
                      <ParameterValue
                        value={parameterDisplayValue(
                          value,
                          indicator?.parameters_schema.properties[key],
                        )}
                      />
                    )}
                  </dd>
                </div>
              ))}
              {!!outputs.length && (
                <div className="metric">
                  <dt>Séries exibidas</dt>
                  <dd>
                    <ul className="effective-parameter-tags">
                      {outputs.map((output, index) => (
                        <li key={index}>{output}</li>
                      ))}
                    </ul>
                  </dd>
                </div>
              )}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
