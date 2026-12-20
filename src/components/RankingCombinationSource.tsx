import { useState } from "react";
import { allPages } from "../api";
import { useQuery } from "../hooks";
import type { Dataset } from "../types";
import { StrategyObservationSources } from "./StrategyObservationSources";
import { ErrorNotice, Loading } from "./common";

export function RankingCombinationSource({
  dataset,
  value,
  filename,
  onChange,
  onBusyChange,
}: {
  dataset?: Dataset;
  value: string;
  filename?: string | null;
  onChange: (raw: string, name: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const candidates = useQuery(
    (signal) =>
      dataset
        ? Promise.resolve([] as Dataset[])
        : allPages<Dataset>("/datasets", signal, (item) => item.id),
    [dataset?.id],
  );
  const [referenceId, setReferenceId] = useState("");
  const [rocPeriod, setRocPeriod] = useState(5);
  const [liquidityPeriod, setLiquidityPeriod] = useState(20);
  const reference =
    dataset ?? candidates.data?.find((item) => item.id === referenceId);
  return (
    <div className="ranking-combination-source">
      {!dataset && (
        <>
          <label>
            Candles de referência do ranking
            <select
              value={referenceId}
              onChange={(event) => setReferenceId(event.target.value)}
            >
              <option value="">Selecione os candles BTCUSDT</option>
              {(candidates.data ?? [])
                .filter(
                  (item) =>
                    item.symbol === "BTCUSDT" && item.quote_asset === "USDT",
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.symbol} · {item.interval} · {item.candle_count}{" "}
                    candles · {new Date(item.first_open_time_ms).toISOString()}{" "}
                    · {item.id}
                  </option>
                ))}
            </select>
          </label>
          <p className="muted">
            A referência define ativo, intervalo e período para consultar ou
            importar a fonte. O processamento valida a cobertura contra os
            candles da sessão em que a combinação for utilizada.
          </p>
          {candidates.loading && <Loading />}
          {candidates.error && (
            <ErrorNotice error={candidates.error} retry={candidates.retry} />
          )}
          {!reference && filename && (
            <p className="muted">
              Fonte salva: {filename}. Selecione os candles de referência para
              validar ou substituir o snapshot.
            </p>
          )}
        </>
      )}
      {reference &&
        reference.symbol === "BTCUSDT" &&
        reference.quote_asset === "USDT" && (
          <StrategyObservationSources
            key={reference.id}
            dataset={reference}
            indicatorId="MOMENTUM_RANKING@2"
            compact
            rankingRocPeriod={rocPeriod}
            rankingLiquidityPeriod={liquidityPeriod}
            value={value}
            filename={filename ?? undefined}
            onChange={onChange}
            onBusyChange={onBusyChange}
          />
        )}
      {reference &&
        (reference.symbol !== "BTCUSDT" ||
          reference.quote_asset !== "USDT") && (
          <p role="alert">Seleção por ranking exige candles BTCUSDT em USDT.</p>
        )}
      {reference &&
        reference.symbol === "BTCUSDT" &&
        reference.quote_asset === "USDT" && (
          <details className="ranking-query-options">
            <summary>Configurar consulta oficial</summary>
            <p className="muted">
              Após alterar as janelas, consulte a fonte novamente.
            </p>
            <div className="field-grid">
              <label>
                Período do ROC da fonte
                <input
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  value={rocPeriod}
                  onChange={(event) => setRocPeriod(Number(event.target.value))}
                />
              </label>
              <label>
                Período da liquidez da fonte
                <input
                  type="number"
                  min={1}
                  max={10000}
                  step={1}
                  value={liquidityPeriod}
                  onChange={(event) =>
                    setLiquidityPeriod(Number(event.target.value))
                  }
                />
              </label>
            </div>
          </details>
        )}
      <p className="muted ranking-source-note">
        O ranking filtra compras; perder a seleção não gera uma venda.
      </p>
    </div>
  );
}
