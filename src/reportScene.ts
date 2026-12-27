import { analysisSelections } from "./analysis";
import { gapRegions } from "./gapRegions";
import type { Candle, Indicator, Run } from "./types";

const retrospectiveIndicators = new Set([
  "MOON_PHASES@1",
  "ZIGZAG_CONFIRMED@1",
  "ICHIMOKU@1",
  "WILLIAMS_FRACTAL@1",
  "RSI_DIVERGENCE@1",
  "KNOXVILLE_DIVERGENCE@1",
  "WILLIAMS_ALLIGATOR@1",
  "RANGE_GAPS@1",
  "ROLLING_REGRESSION_CHANNEL@1",
]);

function supportsRetrospectiveDrawings(id: string) {
  return (
    retrospectiveIndicators.has(id) ||
    id.startsWith("MA_RIBBON@") ||
    id.startsWith("PIVOT_")
  );
}

export function hasRetrospectiveDrawings(run?: Run) {
  return analysisSelections(run).some((study) =>
    supportsRetrospectiveDrawings(study.indicator_id),
  );
}
export type SceneShape = {
  kind: "line" | "box";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  dashed?: boolean;
  label?: string;
};
export interface ReportScene {
  shapes: SceneShape[];
  notes: string[];
  activeGaps: number;
  gaps: {
    origin_time_ms: number;
    lower: string;
    upper: string;
    up: boolean;
    active: boolean;
  }[];
  hiddenKeys: string[];
}
/** Retrospective geometry is presentation only; persisted causal points stay intact. */
export function reportScene(
  candles: Candle[],
  points: Indicator[],
  run?: Run,
  options?: { latestPitchforkOnly?: boolean },
): ReportScene {
  const scene: ReportScene = {
    shapes: [],
    notes: [],
    activeGaps: 0,
    gaps: [],
    hiddenKeys: [],
  };
  if (!candles.length || !run) return scene;
  const studies = analysisSelections(run);
  const indices = new Map(candles.map((c, i) => [c.open_time_ms, i])),
    last = candles.length - 1;
  const add = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color = "#d8a95a",
    dashed = false,
    kind: "line" | "box" = "line",
  ) => {
    if ([x1, y1, x2, y2].every(Number.isFinite))
      scene.shapes.push({ kind, x1, y1, x2, y2, color, dashed });
  };
  for (const study of studies) {
    const get = (row: Indicator, name: string) => {
      const raw = row.values[study.key + "__" + name];
      if (raw == null) return undefined;
      const value = Number(raw);
      return Number.isFinite(value) ? value : undefined;
    };
    const id = study.indicator_id;
    if (!supportsRetrospectiveDrawings(id)) continue;
    if (id === "PIVOT_PITCHFORK@1" && options?.latestPitchforkOnly) continue;
    const before = scene.shapes.length;
    if (id === "MOON_PHASES@1") {
      const labels = [
        "Lua nova",
        "Quarto crescente",
        "Lua cheia",
        "Quarto minguante",
      ];
      for (const row of points) {
        const quarter = get(row, "quarter"),
          x = indices.get(row.open_time_ms);
        if (
          x === undefined ||
          quarter === undefined ||
          !Number.isInteger(quarter) ||
          quarter < 0 ||
          quarter > 3
        )
          continue;
        scene.shapes.push({
          kind: "line",
          x1: x,
          x2: x,
          y1: Number(candles[x].high),
          y2: Number(candles[x].low),
          color: "#d8b9ed",
          dashed: true,
          label: labels[quarter],
        });
      }
      scene.notes.push(
        "Fases lunares nos candles que contêm o instante astronômico, publicadas no fechamento.",
      );
    }
    if (id === "ZIGZAG_CONFIRMED@1") {
      const anchors: { x: number; y: number; side: number }[] = [];
      for (const row of points) {
        const stamp = get(row, "pivot_time_ms"),
          value = get(row, "value"),
          side = get(row, "side"),
          x = stamp === undefined ? undefined : indices.get(stamp);
        if (x === undefined || value === undefined || side === undefined)
          continue;
        const previous = anchors.at(-1);
        if (previous?.x === x && previous.y === value) continue;
        if (previous?.side === side)
          anchors[anchors.length - 1] = { x, y: value, side };
        else anchors.push({ x, y: value, side });
      }
      for (let i = 1; i < anchors.length; i++)
        add(
          anchors[i - 1].x,
          anchors[i - 1].y,
          anchors[i].x,
          anchors[i].y,
          "#efac65",
          i === anchors.length - 1,
        );
      scene.notes.push(
        "Zigzag nas origens dos pivôs; última perna tracejada e revisável.",
      );
    }
    if (id === "ICHIMOKU@1") {
      const shift = Number(study.parameters.base ?? 26);
      let previous: { x: number; a: number; b: number } | undefined;
      for (const row of points) {
        const x = indices.get(row.open_time_ms),
          a = get(row, "span_a"),
          b = get(row, "span_b");
        if (x === undefined || a === undefined || b === undefined) {
          previous = undefined;
          continue;
        }
        if (previous) {
          add(previous.x, previous.a, x + shift, a, "#44b79b");
          add(previous.x, previous.b, x + shift, b, "#d97588");
          add(
            x + shift,
            Math.min(a, b),
            x + shift,
            Math.max(a, b),
            a >= b ? "#238d6755" : "#c4526655",
          );
        }
        previous = { x: x + shift, a, b };
      }
      for (let i = 1; i < candles.length; i++)
        add(
          i - 1 - shift,
          Number(candles[i - 1].close),
          i - shift,
          Number(candles[i].close),
          "#c5a2e0",
          true,
        );
      scene.notes.push(
        "Ichimoku com nuvem deslocada e Chikou retrospectivo; não altera disponibilidade dos cálculos.",
      );
    }
    if (id.startsWith("MA_RIBBON@")) {
      for (const row of points) {
        const x = indices.get(row.open_time_ms),
          a = get(row, "short"),
          b = get(row, "longest");
        if (x !== undefined && a !== undefined && b !== undefined)
          add(
            x,
            Math.min(a, b),
            x,
            Math.max(a, b),
            a >= b ? "#238d6755" : "#c4526655",
          );
      }
      scene.notes.push("Faixa colorida entre a média curta e a mais longa.");
    }
    if (
      id === "WILLIAMS_FRACTAL@1" ||
      id === "RSI_DIVERGENCE@1" ||
      id === "KNOXVILLE_DIVERGENCE@1"
    ) {
      for (const row of points) {
        const origin = get(row, "pivot_time_ms"),
          x = origin === undefined ? undefined : indices.get(origin);
        if (x === undefined) continue;
        const low = get(row, "low"),
          high = get(row, "high"),
          bull = get(row, "bullish"),
          bear = get(row, "bearish");
        if (low !== undefined || bull)
          add(
            x - 0.3,
            Number(candles[x].low),
            x + 0.3,
            Number(candles[x].low),
            "#4bd3aa",
          );
        if (high !== undefined || bear)
          add(
            x - 0.3,
            Number(candles[x].high),
            x + 0.3,
            Number(candles[x].high),
            "#f07e91",
          );
      }
      scene.notes.push(
        "Marcações nas origens confirmadas; a confirmação ocorre depois da barra marcada.",
      );
    }
    if (id === "WILLIAMS_ALLIGATOR@1") {
      for (const [name, periodDefault, shiftDefault, color] of [
        ["jaw", 13, 8, "#a6b9ee"],
        ["teeth", 8, 5, "#ef9aa9"],
        ["lips", 5, 3, "#7de6bd"],
      ] as const) {
        const period = Number(
            study.parameters[name + "_period"] ?? periodDefault,
          ),
          shift = Number(study.parameters[name + "_shift"] ?? shiftDefault);
        let sum = 0,
          value: number | undefined,
          previous: { x: number; y: number } | undefined;
        for (let i = 0; i < candles.length; i++) {
          const middle = (Number(candles[i].high) + Number(candles[i].low)) / 2;
          if (i < period) {
            sum += middle;
            if (i === period - 1) value = sum / period;
          } else value = (value! * (period - 1) + middle) / period;
          if (value === undefined) continue;
          const current = { x: i + shift, y: value };
          if (previous)
            add(previous.x, previous.y, current.x, current.y, color);
          previous = current;
        }
      }
      scene.notes.push(
        "Alligator: deslocamentos gráficos incluem extensão além do último candle; não acrescentam observações de mercado.",
      );
    }
    if (id === "RANGE_GAPS@1") {
      const gaps = gapRegions(candles);
      scene.activeGaps += gaps.filter((g) => g.active).length;
      scene.gaps.push(
        ...gaps
          .filter((g) => g.active)
          .map((g) => ({
            origin_time_ms: candles[Math.ceil(g.from)].open_time_ms,
            lower: g.lower,
            upper: g.upper,
            up: g.up,
            active: g.active,
          })),
      );
      for (const gap of gaps)
        add(
          gap.from,
          Number(gap.lower),
          gap.to,
          Number(gap.upper),
          gap.up ? "#44b79b" : "#d97588",
          gap.active,
          "box",
        );
      scene.notes.push(
        `Gaps: ${gaps.filter((g) => g.active).length} ativos; caixas até o primeiro preenchimento completo.`,
      );
    }
    if (id === "ROLLING_REGRESSION_CHANNEL@1") {
      const length = Math.min(
        candles.length,
        Number(study.parameters.period ?? 120),
      );
      if (length < 2) continue;
      const offset = candles.length - length,
        ys = candles.slice(offset).map((c) => Number(c.close)),
        mean = ys.reduce((a, b) => a + b, 0) / length,
        middle = (length - 1) / 2;
      const slope =
        ys.reduce((sum, y, i) => sum + (i - middle) * (y - mean), 0) /
        ys.reduce((sum, _, i) => sum + (i - middle) ** 2, 0);
      const deviation =
        Math.sqrt(
          ys.reduce(
            (sum, y, i) => sum + (y - (mean + slope * (i - middle))) ** 2,
            0,
          ) / length,
        ) * Number(study.parameters.multiplier ?? 2);
      for (const delta of [0, -deviation, deviation])
        add(
          offset,
          mean - slope * middle + delta,
          last,
          mean + slope * middle + delta,
          "#c4a6eb",
          true,
        );
      scene.notes.push("OLS do último recorte desenhado retrospectivamente.");
    }
    if (id.startsWith("PIVOT_")) {
      const row = points.at(-1);
      if (!row) continue;
      const origins = [
        "a_time_ms",
        "b_time_ms",
        "c_time_ms",
        "first_time_ms",
        "second_time_ms",
      ]
        .map((k) => get(row, k))
        .filter((v): v is number => v !== undefined)
        .map((t) => indices.get(t))
        .filter((v): v is number => v !== undefined);
      if (!origins.length) continue;
      const start = Math.min(...origins);
      const names = Object.keys(row.values)
        .filter(
          (k) => k.startsWith(study.key + "__") && !k.endsWith("_time_ms"),
        )
        .map((k) => k.slice(study.key.length + 2));
      for (const name of names) {
        const value = get(row, name);
        if (value === undefined) continue;
        let slope = 0;
        if (id === "PIVOT_TRENDLINE@1" || id === "PIVOT_PITCHFORK@1") {
          const previous = points.at(-2),
            x = indices.get(row.open_time_ms),
            px = previous ? indices.get(previous.open_time_ms) : undefined,
            pv = previous ? get(previous, name) : undefined;
          if (
            x === undefined ||
            px === undefined ||
            pv === undefined ||
            x === px
          )
            continue;
          const unchanged = [
            "a_time_ms",
            "b_time_ms",
            "c_time_ms",
            "first_time_ms",
            "second_time_ms",
          ].every(
            (k) => get(row, k) === (previous ? get(previous, k) : undefined),
          );
          if (!unchanged) continue;
          slope = (value - pv) / (x - px);
        }
        add(
          start,
          value - slope * (last - start),
          last,
          value,
          "#dab265",
          true,
        );
      }
      scene.notes.push(
        "Projeções pelas últimas âncoras confirmadas, estendidas às suas origens.",
      );
    }
    if (scene.shapes.length > before) {
      const fields =
        id === "ICHIMOKU@1"
          ? ["span_a", "span_b"]
          : id.startsWith("MA_RIBBON@")
            ? []
            : id === "RANGE_GAPS@1"
              ? ["lower", "upper"]
              : Object.keys(points.at(-1)?.values ?? {})
                  .filter((key) => key.startsWith(study.key + "__"))
                  .map((key) => key.slice(study.key.length + 2));
      scene.hiddenKeys.push(
        ...fields
          .map((field) => study.key + "__" + field)
          .filter((key) => run.series_metadata?.[key]?.unit === "price"),
      );
    }
  }
  return scene;
}
