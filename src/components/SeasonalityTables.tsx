import { SeasonalityBars } from "./SeasonalityBars";
import type { Indicator, Run } from "../types";
import {
  calendarMonths,
  calendarMetrics,
  calendarOutput,
  calendarSelections,
} from "../seasonality";
import { format, utc } from "../utils";

export function SeasonalityTables({
  run,
  points,
}: {
  run?: Run;
  points: Indicator[];
}) {
  const last = points.at(-1);
  const selections = calendarSelections(run);
  if (!last || !selections.length) return null;
  return (
    <>
      {selections.map((selection) => (
        <section
          className="panel seasonality-panel"
          key={selection.key}
          aria-label={`Sazonalidade de ${selection.key}`}
        >
          <h3>Sazonalidade dos 12 meses · {selection.key}</h3>
          <p>
            Estatísticas dos meses UTC completos disponíveis até a última
            observação: {utc(last.open_time_ms)} (abertura do candle). Valores
            conhecidos no fechamento, independentes do zoom do gráfico.
          </p>
          {run && (
            <SeasonalityBars study={selection.key} last={last} run={run} />
          )}
          <div
            className="table-wrap"
            role="region"
            aria-label={`Tabela mensal de ${selection.key}`}
            tabIndex={0}
          >
            <table className="seasonality-table">
              <caption>
                {selection.key} · Estatísticas por mês do calendário UTC
              </caption>
              <thead>
                <tr>
                  <th scope="col">Mês</th>
                  <th scope="col">Retorno médio (%)</th>
                  <th scope="col">Desvio amostral (%)</th>
                  <th scope="col">Meses completos na amostra</th>
                </tr>
              </thead>
              <tbody>
                {calendarMonths.map((month, index) => (
                  <tr key={month}>
                    <th scope="row">{month}</th>
                    {calendarMetrics.map((metric) => {
                      const key = `${selection.key}__${calendarOutput(index + 1, metric)}`;
                      const selected = Object.hasOwn(
                        run?.series_metadata ?? {},
                        key,
                      );
                      return (
                        <td key={metric}>
                          {selected
                            ? format(last.values[key])
                            : "Não selecionado"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted">
            Média sem amostras e desvio com menos de duas ocorrências ficam
            indisponíveis. Zero na contagem é válido. Apenas as saídas
            selecionadas são apresentadas; CSV/JSON preservam todos os pontos e
            os valores originais. Em telas estreitas, deslize a tabela na
            horizontal.
          </p>
        </section>
      ))}
    </>
  );
}
