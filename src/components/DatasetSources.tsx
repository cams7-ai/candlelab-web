import { useDatasets } from "../datasetQueries";
import { parseStringList } from "../analysis";
import { datasetName } from "../utils";
export function DatasetSources({
  study,
  indicatorId,
  parameters,
  value,
  onChange,
  interval,
}: {
  study: string;
  indicatorId: string;
  parameters: Record<string, string | number>;
  value?: Record<string, string>;
  onChange: (sources: Record<string, string>) => void;
  interval?: string;
}) {
  const datasets = useDatasets();
  const symbols = ["RETURN_CORRELATION@1", "CORRELATION@2"].includes(
    indicatorId,
  )
    ? [String(parameters.comparison_symbol ?? "ETHUSDT")]
    : parseStringList(parameters.universe_json);
  return (
    <details>
      <summary>Usar datasets carregados como fonte</summary>
      <p>
        Escolha uma fonte para cada ativo do estudo. Ao vincular, o JSON manual
        é substituído por um snapshot dos candles selecionados, com hashes de
        origem. Os intervalos e timestamps devem coincidir com o principal.
      </p>
      {datasets.error ? (
        <p role="alert">Falha ao carregar fontes de dados.</p>
      ) : (
        symbols.map((symbol) => (
          <label key={symbol}>
            Fonte de {symbol}
            <select
              aria-label={`Fonte ${study} · ${symbol}`}
              value={value?.[symbol] ?? ""}
              required={!!value && Object.keys(value).length > 0}
              onChange={(e) => {
                const sources = { ...value };
                if (e.target.value) sources[symbol] = e.target.value;
                else delete sources[symbol];
                onChange(sources);
              }}
            >
              <option value="">Usar JSON manual / sem vínculo</option>
              {datasets.data
                ?.filter((d) => d.symbol === symbol && d.interval === interval)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {datasetName(d)} · {d.candle_count} candles
                  </option>
                ))}
            </select>
          </label>
        ))
      )}
    </details>
  );
}
