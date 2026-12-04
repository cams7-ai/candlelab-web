import { analysisSelections, parseStringList } from "../analysis";
import type { Indicator, Run } from "../types";
import { utc } from "../utils";

const ratingFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});
export function RatingsTimeframesTable({
  run,
  points,
}: {
  run?: Run;
  points: Indicator[];
}) {
  const last = points.at(-1);
  if (!run || !last) return null;
  const studies = analysisSelections(run);
  return (
    <>
      {studies
        .filter((s) => s.indicator_id === "TECHNICAL_RATINGS_MTF@1")
        .map((s) => {
          const frames = parseStringList(s.parameters.timeframes_json, [
            "1h",
            "4h",
            "1d",
          ]);
          const value = (f: string, metric: string) =>
            last.values[`${s.key}__tf_${f}_${metric}`];
          return (
            <section
              className="panel"
              aria-label={`Ratings por timeframe · ${s.key}`}
              key={s.key}
            >
              <h3>Technical Ratings por timeframe · {s.key}</h3>
              <p>
                Somente candles UTC completos e fechados. Cada linha mantém o
                último valor confirmado enquanto o próximo candle está em
                formação. Sem histórico suficiente, o rating fica indisponível.
                A tabela arredonda a quatro casas; JSON/CSV preservam a precisão
                completa.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Timeframe</th>
                      <th>Todos</th>
                      <th>Médias</th>
                      <th>Osciladores</th>
                      <th>Último fechamento UTC</th>
                    </tr>
                  </thead>
                  <tbody>
                    {frames.map((f) => (
                      <tr key={f}>
                        <th scope="row">{f}</th>
                        {["rating", "ma_rating", "oscillator_rating"].map(
                          (m) => (
                            <td key={m} title={value(f, m) ?? undefined}>
                              {value(f, m) == null
                                ? "Indisponível"
                                : ratingFormat.format(Number(value(f, m)))}
                            </td>
                          ),
                        )}
                        <td>
                          {value(f, "closed_at_ms") == null
                            ? "Indisponível"
                            : utc(Number(value(f, "closed_at_ms")))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
    </>
  );
}
