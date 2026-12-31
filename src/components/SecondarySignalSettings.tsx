import { useVisualSources } from "../datasetSources";
import type { Dataset } from "../types";
import { datasetName } from "../utils";
import {
  defaultSecondaryFilters,
  secondaryFilterLabels,
  effectiveSecondaryWarmup,
  type SecondarySignals,
} from "../secondarySignals";
import { ErrorNotice } from "./common";

export function SecondarySignalSettings({
  dataset,
  value,
  onChange,
  disabled,
  warmupBars,
}: {
  dataset: Dataset;
  value?: SecondarySignals;
  onChange: (value?: SecondarySignals) => void;
  disabled: boolean;
  warmupBars?: number;
}) {
  const query = useVisualSources(dataset.id);
  const sources = query.data ?? [];
  return (
    <fieldset disabled={disabled || query.loading}>
      <legend>Intervalos dos sinais e das execuções</legend>
      <label className="toggle">
        <input
          type="checkbox"
          aria-label="Processar sinais nos candles secundários"
          checked={!!value}
          disabled={!sources.length || !!query.error}
          onChange={(event) => {
            const source = sources[0];
            onChange(
              event.target.checked && source
                ? {
                    ...defaultSecondaryFilters,
                    dataset_id: source.id,
                    interval: source.interval as SecondarySignals["interval"],
                  }
                : undefined,
            );
          }}
        />
        Processar sinais nos candles secundários
      </label>
      {!value && (
        <p className="muted">
          Desativado: mantém o processamento atual usando somente os candles
          principais.
        </p>
      )}
      {!query.loading && !query.error && !sources.length && (
        <p className="muted">
          Cadastre uma fonte secundária na edição dos candles para habilitar
          este modo.
        </p>
      )}
      {query.error && <ErrorNotice error={query.error} retry={query.retry} />}
      {value && (
        <>
          <label>
            Fonte dos sinais secundários
            <select
              aria-label="Fonte dos sinais secundários"
              value={value.dataset_id}
              onChange={(event) => {
                const source = sources.find(
                  (item) => item.id === event.target.value,
                );
                if (source)
                  onChange({
                    ...value,
                    dataset_id: source.id,
                    interval: source.interval as SecondarySignals["interval"],
                  });
              }}
            >
              {sources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.interval} · {datasetName(source)}
                </option>
              ))}
            </select>
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              aria-label="Executar na próxima abertura secundária (reação rápida)"
              checked={value.execute_on_secondary === true}
              onChange={(event) => {
                const next = { ...value };
                if (event.target.checked) next.execute_on_secondary = true;
                else delete next.execute_on_secondary;
                onChange(next);
              }}
            />
            Reação rápida — executar na próxima abertura secundária
          </label>
          <p className="muted">
            Sinais calculados no fechamento de {value.interval}; ordens
            executadas somente na próxima abertura{" "}
            {value.execute_on_secondary ? "secundária" : "principal"} de{" "}
            {value.execute_on_secondary ? value.interval : dataset.interval}. O
            principal fornece contexto somente com candles fechados. Os períodos
            da estratégia contam candles de {value.interval}.
          </p>
          <p className="muted">
            Uma intenção fica pendente até a abertura{" "}
            {value.execute_on_secondary ? "secundária" : "principal"}: sinais
            repetidos não duplicam ordens; um sinal contrário cancela a
            intenção. Saídas de risco têm prioridade e também aguardam a
            abertura {value.execute_on_secondary ? "secundária" : "principal"}.
            Se a liquidação final estiver habilitada, ela usa a última abertura{" "}
            {value.execute_on_secondary ? "secundária" : "principal"} da
            amostra, sem novas entradas a partir dessa janela.
          </p>
          {value.execute_on_secondary && (
            <p className="muted">
              Reação rápida ativada: sinais e proteções são avaliados no
              fechamento secundário e executados na abertura secundária
              seguinte. A mudança pode aumentar as operações e os custos; não
              garante maior lucro.
            </p>
          )}
          <p className="muted">
            A pausa conta o intervalo mínimo entre compras executadas.
            Cancelamentos e ordens rejeitadas não iniciam a pausa. Estratégias
            que permitem adições mantêm seus limites de caixa e risco. Em ordens
            de pivô, o nível de saída permanece elegível enquanto houver posição
            até seu preenchimento.
          </p>
          <label className="toggle">
            <input
              type="checkbox"
              aria-label="Alinhar aquecimento ao período principal"
              disabled={warmupBars === undefined}
              checked={value.warmup_basis === "primary"}
              onChange={(event) =>
                onChange({
                  ...value,
                  warmup_basis: event.target.checked ? "primary" : "secondary",
                })
              }
            />
            Alinhar aquecimento ao período principal
          </label>
          <p className="muted">
            {warmupBars === undefined
              ? "Esta seleção não possui aquecimento global para converter; aquecimentos de componentes continuam no secundário."
              : value.warmup_basis === "primary"
                ? "O aquecimento explícito preserva a duração configurada no principal."
                : "O aquecimento explícito conta somente candles secundários."}
            {warmupBars !== undefined &&
              Number.isFinite(warmupBars) &&
              ` ${warmupBars} candles de ${value.warmup_basis === "primary" ? dataset.interval : value.interval} equivalem a ${effectiveSecondaryWarmup(warmupBars, dataset.interval, value)} candles de ${value.interval}.`}{" "}
            Os demais períodos dos indicadores continuam no intervalo
            secundário.
          </p>
          {Object.entries(secondaryFilterLabels).map(([key, label]) => (
            <label key={key} className="toggle">
              <input
                type="checkbox"
                aria-label={label}
                checked={
                  value[key as keyof typeof secondaryFilterLabels] !== false
                }
                onChange={(event) =>
                  onChange({ ...value, [key]: event.target.checked })
                }
              />
              {label}
            </label>
          ))}
          <div className="field-grid secondary-filter-fields">
            {(
              [
                [
                  "context_period",
                  "Média de contexto (candles principais)",
                  2,
                  500,
                ],
                ["confirmations", "Fechamentos consecutivos de alta", 1, 5],
                [
                  "cooldown_bars",
                  "Intervalo mínimo entre entradas (candles secundários)",
                  0,
                  1000,
                ],
              ] as const
            ).map(([key, label, min, max]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  disabled={
                    value[
                      {
                        context_period: "trend_filter",
                        confirmations: "confirmation_filter",
                        cooldown_bars: "cooldown_filter",
                      }[key] as keyof typeof secondaryFilterLabels
                    ] === false
                  }
                  required
                  min={min}
                  max={max}
                  step="1"
                  value={value[key]}
                  onChange={(event) =>
                    onChange({ ...value, [key]: Number(event.target.value) })
                  }
                />
              </label>
            ))}
            <label>
              Corpo mínimo do candle (0–1)
              <input
                required
                disabled={value.body_filter === false}
                type="number"
                min="0"
                max="1"
                step="0.01"
                value={value.min_body_ratio}
                onChange={(event) =>
                  onChange({ ...value, min_body_ratio: event.target.value })
                }
              />
            </label>
          </div>
          <p className="muted">
            Filtros aplicados às compras: tendência do principal, confirmação,
            corpo mínimo e pausa entre entradas. Saídas e proteções mantêm sua
            prioridade. Compare um filtro por vez e inclua custos; desativá-lo
            não garante lucro. Resultados precisam ser avaliados em dados novos.
            A fonte, o intervalo e os filtros ficam registrados neste
            processamento.
          </p>
        </>
      )}
    </fieldset>
  );
}
