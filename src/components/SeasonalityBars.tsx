import type { Indicator, Run } from "../types";
import { calendarMonths, calendarOutput } from "../seasonality";
export function SeasonalityBars({
  study,
  last,
  run,
}: {
  study: string;
  last: Indicator;
  run: Run;
}) {
  const values = calendarMonths.map((_, i) => {
    const key = study + "__" + calendarOutput(i + 1, "mean_return_pct"),
      raw = last.values[key];
    return Object.hasOwn(run.series_metadata ?? {}, key) && raw != null
      ? Number(raw)
      : null;
  });
  const limit = Math.max(
    1,
    ...values
      .filter((v): v is number => v !== null && Number.isFinite(v))
      .map(Math.abs),
  );
  return (
    <figure aria-label={`Comparação mensal de ${study}`}>
      <svg
        viewBox="0 0 600 230"
        role="img"
        aria-label="Retornos médios dos meses UTC completos"
        style={{ width: "100%", maxHeight: 300 }}
      >
        <line x1="10" y1="110" x2="590" y2="110" stroke="#9bb3bf" />
        {values.map((value, i) => {
          const x = 14 + i * 48,
            height = value === null ? 0 : (Math.abs(value) / limit) * 90;
          return (
            <g key={i}>
              <title>
                {calendarMonths[i]}:{" "}
                {value === null
                  ? "sem média selecionada"
                  : value.toFixed(4) + "%"}
              </title>
              {value !== null && (
                <rect
                  x={x}
                  y={value >= 0 ? 110 - height : 110}
                  width="30"
                  height={Math.max(0.3, height)}
                  fill={value >= 0 ? "#2bbf9c" : "#e86f88"}
                />
              )}
              <text
                x={x + 15}
                y="220"
                fill="#bbcad5"
                textAnchor="middle"
                fontSize="11"
              >
                {calendarMonths[i].slice(0, 3)}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        Comparação dos retornos médios selecionados; ausência de barra indica
        valor indisponível. Estatística histórica, sem projeção de resultado.
      </figcaption>
    </figure>
  );
}
