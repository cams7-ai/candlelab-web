import { useState } from "react";
import { useDatasets } from "../datasetQueries";
import { parseStringList } from "../analysis";
import { datasetName, utc } from "../utils";
import type { Dataset } from "../types";
import { CandleSourceDialog } from "./CandleSourceDialog";
import { Icon } from "./Icon";
import { PRIOR_DAY_PROFILE } from "../profileSource";
import {
  coversSource,
  indicatorSourceRequirement,
  isMinuteSource,
  intrabarIntervalIssue,
  breadthSourceIssue,
  breadthDatasetSources,
  correlationSourceIssue,
} from "../indicatorSources";

export function DatasetSources({
  study,
  indicatorId,
  parameters,
  value,
  onChange,
  interval,
  dataset,
  requireSource = false,
  timeWindowName,
}: {
  study: string;
  indicatorId: string;
  parameters: Record<string, string | number>;
  value?: Record<string, string>;
  onChange: (sources: Record<string, string>) => void;
  interval?: string;
  dataset?: Dataset;
  requireSource?: boolean;
  timeWindowName?: string;
}) {
  const datasets = useDatasets();
  const [searchSymbol, setSearchSymbol] = useState<string>();
  const [acquired, setAcquired] = useState<Dataset[]>([]);
  const [notice, setNotice] = useState("");
  const available = [
    ...acquired,
    ...(datasets.data ?? []).filter(
      (d) => !acquired.some((item) => item.id === d.id),
    ),
  ];
  if (dataset && !available.some((item) => item.id === dataset.id))
    available.push(dataset);
  const minute = isMinuteSource(indicatorId);
  const breadth = indicatorId.startsWith("BREADTH_");
  const correlation = ["RETURN_CORRELATION@1", "CORRELATION@2"].includes(
    indicatorId,
  );
  const sourceCards = breadth || correlation || minute;
  const issue = intrabarIntervalIssue(
    indicatorId,
    interval,
    Number(parameters.aggregate_minutes ?? 60),
  );
  const symbols = minute
    ? dataset
      ? [dataset.symbol]
      : []
    : correlation
      ? [String(parameters.comparison_symbol ?? "ETHUSDT")]
      : parseStringList(parameters.universe_json);
  const requirement =
    dataset && searchSymbol
      ? indicatorSourceRequirement(
          indicatorId,
          parameters,
          dataset,
          searchSymbol,
        )
      : undefined;
  const range =
    minute && dataset
      ? indicatorSourceRequirement(indicatorId, parameters, dataset)
      : undefined;
  const sources = Object.fromEntries(
    Object.entries(
      breadthDatasetSources(indicatorId, parameters, dataset, value),
    ).filter(([symbol]) => symbols.includes(symbol)),
  );
  const pending =
    breadthSourceIssue(indicatorId, parameters, sources) ??
    correlationSourceIssue(indicatorId, parameters, sources);
  return (
    <details
      open={minute || sourceCards ? true : undefined}
      className={sourceCards ? "breadth-sources" : undefined}
    >
      <summary>
        {minute
          ? indicatorId === PRIOR_DAY_PROFILE
            ? "Fonte auxiliar de 1m para o perfil diário"
            : "Fonte auxiliar de 1m para o indicador intrabar"
          : breadth
            ? "Fontes dos ativos do universo"
            : correlation
              ? "Fonte do ativo de comparação"
              : "Usar datasets carregados como fonte"}
      </summary>
      <div className="actions profile-source-actions">
        {minute && (
          <button
            type="button"
            onClick={() => dataset && setSearchSymbol(dataset.symbol)}
            disabled={!dataset || !!issue}
          >
            <Icon name="download" />
            Carregar fonte de 1m
          </button>
        )}
        <button
          type="button"
          onClick={datasets.retry}
          disabled={datasets.loading}
        >
          {minute ? "Atualizar fontes de 1m" : "Atualizar fontes"}
        </button>
      </div>
      {minute ? (
        <div>
          <p>
            O cálculo usa candles reais de 1m do mesmo ativo e apresenta os
            resultados no intervalo da sessão. Busque na Binance, envie um JSON
            ou selecione um dataset já carregado. {range?.description}
          </p>
          {range && (
            <p role="status" aria-live="polite">
              {timeWindowName
                ? `Cobertura necessária para a janela selecionada (${timeWindowName}):`
                : "Cobertura necessária:"}{" "}
              {utc(range.start)} até {utc(range.end)} (abertura do último
              candle, UTC).
            </p>
          )}
        </div>
      ) : sourceCards ? (
        <div className="breadth-source-description">
          <p>
            {correlation
              ? "Selecione uma fonte de candles para o ativo de comparação, busque na Binance ou envie um JSON. A fonte deve usar o intervalo"
              : "Selecione uma fonte de candles para cada ativo abaixo, busque na Binance ou envie um JSON. Todas devem usar o intervalo"}{" "}
            <strong>{interval}</strong> e cobrir os mesmos horários da sessão.
          </p>
          {dataset && (
            <p className="muted">
              Cobertura: {utc(dataset.first_open_time_ms)} até{" "}
              {utc(dataset.last_open_time_ms)} (abertura do último candle, UTC).
            </p>
          )}
          {breadth && indicatorId !== "BREADTH_CVI@1" && (
            <p className="muted">
              {indicatorId === "BREADTH_LINE@1"
                ? "Exemplo 003: a Linha A/D acumula a quantidade de ativos em alta menos a quantidade em baixa e começa em zero."
                : "Exemplo 004: a Razão A/D divide os ativos em alta pelos ativos em baixa. Sem ativos em baixa, o resultado fica ausente; isso não indica falta de candles."}{" "}
              Os exemplos usam BTC, ETH, BNB, SOL e XRP contra USDT, em 1h.
              Ativos estáveis são contados separadamente. Este universo não
              representa todo o mercado.
            </p>
          )}
          <p role="status" className={pending ? "muted" : "accent"}>
            {!breadth && !Object.keys(sources).length && !pending
              ? "Observações manuais fornecidas."
              : `${Object.keys(sources).length} de ${symbols.length} fontes selecionadas.`}
          </p>
          {pending && <p className="muted">{pending}</p>}
          {correlation && (
            <p className="muted">
              Ao selecionar uma fonte, os fechamentos de comparação são obtidos
              dos candles vinculados. Para informar os fechamentos manualmente,
              deixe a fonte sem vínculo e abra as configurações avançadas.
            </p>
          )}
        </div>
      ) : (
        <p>
          Escolha uma fonte para cada ativo do estudo. Busque na Binance, envie
          um JSON de candles ou use datasets carregados. Ao vincular, o JSON
          manual é substituído por um snapshot com os candles da sessão e hashes
          de origem. Vincule todos os ativos do universo; os intervalos e
          timestamps devem coincidir com o principal.
        </p>
      )}
      {issue && <p role="alert">{issue}</p>}
      {notice && (
        <p role="status" className="accent">
          {notice}
        </p>
      )}
      {requirement && (
        <CandleSourceDialog
          requirement={requirement}
          existingDatasets={available}
          onClose={() => setSearchSymbol(undefined)}
          onComplete={(source, reused) => {
            setAcquired((items) => [
              source,
              ...items.filter((item) => item.id !== source.id),
            ]);
            datasets.retry();
            onChange({ ...sources, [source.symbol]: source.id });
            setNotice(
              reused
                ? "Fonte já cadastrada reutilizada e selecionada. Nenhum dataset duplicado foi criado."
                : minute
                  ? "Fonte de 1m carregada e selecionada para este indicador."
                  : `Fonte de ${source.symbol} carregada e selecionada para este indicador.`,
            );
            setSearchSymbol(undefined);
          }}
        />
      )}
      {datasets.error && !acquired.length ? (
        <p role="alert">Falha ao carregar fontes de dados.</p>
      ) : (
        <div className={sourceCards ? "breadth-source-grid" : undefined}>
          {symbols.map((symbol) => (
            <div
              key={symbol}
              className={sourceCards ? "breadth-source-card" : undefined}
            >
              {breadth && dataset && sources[symbol] === dataset.id ? (
                <strong>Fonte de {symbol}</strong>
              ) : (
                <label>
                  Fonte de {symbol}
                  <select
                    aria-label={`Fonte ${study} · ${symbol}`}
                    value={sources[symbol] ?? ""}
                    required={
                      minute
                        ? interval !== "1m" || requireSource
                        : breadth || Object.keys(sources).length > 0
                    }
                    onChange={(e) => {
                      setNotice("");
                      const next = { ...sources };
                      if (e.target.value) next[symbol] = e.target.value;
                      else delete next[symbol];
                      onChange(next);
                    }}
                  >
                    <option value="">
                      {minute
                        ? interval === "1m" && !requireSource
                          ? "Usar candles de 1m da própria sessão"
                          : "Selecione um dataset de 1m com a cobertura necessária"
                        : sourceCards
                          ? "Selecione uma fonte de candles"
                          : "Usar JSON manual / sem vínculo"}
                    </option>
                    {available
                      .filter((d) =>
                        dataset
                          ? coversSource(
                              d,
                              indicatorSourceRequirement(
                                indicatorId,
                                parameters,
                                dataset,
                                symbol,
                              ),
                            )
                          : d.symbol === symbol && d.interval === interval,
                      )
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {datasetName(d)} · {d.candle_count} candles
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {sourceCards && (
                <small
                  className={
                    sources[symbol] ||
                    (minute && interval === "1m" && !requireSource)
                      ? "accent"
                      : "muted"
                  }
                >
                  {breadth && dataset && sources[symbol] === dataset.id
                    ? "Candles principais da sessão selecionados automaticamente"
                    : sources[symbol]
                      ? "Fonte selecionada"
                      : minute && interval === "1m" && !requireSource
                        ? "Candles da própria sessão"
                        : "Fonte pendente"}
                </small>
              )}
              {!minute &&
                !(breadth && dataset && sources[symbol] === dataset.id) && (
                  <button
                    type="button"
                    disabled={!dataset}
                    aria-label={`Carregar candles de ${symbol}`}
                    onClick={() => setSearchSymbol(symbol)}
                  >
                    <Icon name="download" />
                    {sourceCards
                      ? "Carregar fonte"
                      : `Carregar candles de ${symbol}`}
                  </button>
                )}
            </div>
          ))}
        </div>
      )}
    </details>
  );
}
