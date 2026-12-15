import { indicatorContext } from "./combinations";
import { analysisSelections } from "./analysis";
import { calendarSeriesKeys } from "./seasonality";
import { drawPdfTableRows, preparePdfTableRows } from "./pdfTable";
import type { jsPDF } from "jspdf";
import type {
  Candle,
  Dataset,
  Indicator,
  Run,
  SeriesDescriptor,
  TradeEvent,
  TimeWindowRange,
} from "./types";
import { saleOutcomes, tradeColors } from "./tradeOutcomes";
import { validateAnalysisSeries } from "./analysisExport";
import { volumeCandleGroups } from "./volumeCandles";
import { chartSeriesLayout } from "./chartSeriesLayout";
import { drawPdfTimeWindow, pdfTimeWindowBounds } from "./pdfTimeWindow";
import { chartPaneHeights, type ChartPaneKind } from "./chartPaneLayout";

export const PDF_TIME_BUCKETS = 240;
// Match the chart's gold/cyan/purple/green/orange hues with print-safe contrast.
export const PDF_SERIES_COLORS = [
  "#a87400",
  "#087f87",
  "#823fb2",
  "#287c3a",
  "#b55d28",
];
export const PDF_HISTOGRAM_COLORS = {
  positive: "#71b8a8",
  negative: "#dd8992",
};
// The same state semantics as the screen, with contrast suited to white paper.
export const PDF_STATE_COLORS = { allowed: "#087f65", blocked: "#bf3545" };

function binaryDescriptor(descriptor: SeriesDescriptor) {
  return (
    descriptor.unit === "state" &&
    descriptor.bounds?.[0] === 0 &&
    descriptor.bounds?.[1] === 1
  );
}

export function pdfPanelKind(panel: PdfPanel): ChartPaneKind {
  if (panel.pane === "volume_bars") return "volume";
  return panel.series.every((series) => binaryDescriptor(series.descriptor))
    ? "state"
    : "study";
}

/** Keep the screen's relative study sizes, adapted to millimetres and A4. */
export function pdfPaneHeight(kind: ChartPaneKind, inline = false) {
  return chartPaneHeights[kind] * (inline ? 0.2 : 0.4);
}
export const PDF_TRADE_MARKER_STYLE = {
  halfWidth: 0.75,
  height: 1.4,
  strength: 0.72,
};

/** Blend vector colors into the white page while preserving the original hue. */
export function pdfMutedColor(color: string, strength = 0.55) {
  const channels = [1, 3, 5].map((offset) =>
    Math.round(
      255 + (parseInt(color.slice(offset, offset + 2), 16) - 255) * strength,
    ),
  );
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

export interface PlotSample {
  index: number;
  value: number;
  run: number;
}
export interface PlotBucket {
  from: number;
  to: number;
  min: number | null;
  max: number | null;
}
export interface PdfSeries {
  color?: string;
  dailyBlocked?: boolean;
  candleGroup?: ReturnType<typeof volumeCandleGroups>[number];
  candlePart?: boolean;
  stepped?: boolean;
  thresholds?: { label: string; value: number }[];
  referenceLevel?: number;
  barColors?: string[];
  key: string;
  descriptor: SeriesDescriptor;
  count: number;
  min: string | null;
  max: string | null;
  last: string | null;
  samples: PlotSample[];
  buckets: PlotBucket[];
}
export interface PdfPanel {
  secondary?: PdfPanel;
  pane: string;
  unit: string;
  series: PdfSeries[];
  range: [number, number] | null;
}
export interface AnalysisPdfModel {
  panels: PdfPanel[];
  origins: PdfSeries[];
  points: number;
  times: number[];
  first: number;
  last: number;
  baseAsset: string;
  quoteAsset: string;
}

export interface PdfTradeMarker {
  index: number;
  side: TradeEvent["side"];
  color: string;
}

/** Locate fills on the original candle axis, independently of visual sampling. */
export function preparePdfTradeMarkers(
  candles: Candle[],
  events: TradeEvent[],
  baseAsset: string,
  feeRate?: string,
): PdfTradeMarker[] {
  const indices = new Map(
    [...candles]
      .sort((a, b) => a.open_time_ms - b.open_time_ms)
      .map((candle, index) => [candle.open_time_ms, index]),
  );
  const outcomes = saleOutcomes(events, feeRate);
  const markers = new Map<string, PdfTradeMarker>();
  for (const event of events) {
    if (event.kind !== "fill" || (event.asset && event.asset !== baseAsset))
      continue;
    const index = indices.get(event.open_time_ms);
    if (index === undefined) continue;
    const color =
      event.side === "BUY"
        ? tradeColors.buy
        : tradeColors[outcomes.get(event.id) ?? "unknown"];
    markers.set(`${index}:${event.side}:${color}`, {
      index,
      side: event.side,
      color,
    });
  }
  return [...markers.values()].sort(
    (a, b) => a.index - b.index || a.side.localeCompare(b.side),
  );
}

/** Full-height execution guides on the original candle time axis. */
export function drawPdfExecutionLines(
  doc: jsPDF,
  markers: PdfTradeMarker[],
  px: (index: number) => number,
  top: number,
  height: number,
) {
  for (const marker of markers) {
    const x = px(marker.index);
    if (!Number.isFinite(x)) continue;
    doc.saveGraphicsState();
    doc
      .setDrawColor(pdfMutedColor(marker.color, 0.55))
      .setLineWidth(0.15)
      .setLineCap("round")
      .setLineDashPattern([0.2, 1], 0)
      .line(x, top, x, top + height);
    doc.restoreGraphicsState();
  }
}

/** Shared execution legend for candle and indicator panels. */
export function drawPdfTradeLegend(doc: jsPDF, y: number) {
  const entries = [
    { x: 14, side: "BUY", color: tradeColors.buy, label: "Compra executada" },
    {
      x: 62,
      side: "SELL",
      color: tradeColors.unknown,
      label: "Venda executada: neutra/indefinida",
    },
    {
      x: 142,
      side: "SELL",
      color: tradeColors.profit,
      label: "Venda com lucro",
    },
    {
      x: 207,
      side: "SELL",
      color: tradeColors.loss,
      label: "Venda com prejuízo",
    },
  ];
  for (const { x, side, color, label } of entries) {
    const { halfWidth, height, strength } = PDF_TRADE_MARKER_STYLE;
    const tip = side === "BUY" ? y - height : y;
    const base = side === "BUY" ? y : y - height;
    doc
      .setFillColor(pdfMutedColor(color, strength))
      .triangle(
        x + 1,
        tip,
        x + 1 - halfWidth,
        base,
        x + 1 + halfWidth,
        base,
        "F",
      );
    doc
      .setFont("helvetica", "normal")
      .setFontSize(7)
      .setTextColor("#182d3c")
      .text(label, x + 4, y);
  }
}

// Exact ordering for the original decimal strings; graph coordinates still use Number.
function compareOriginal(a: string, b: string) {
  if (a === b) return 0;
  const parts = (s: string) => {
    const negative = s.startsWith("-");
    const [whole, tail = ""] = (negative ? s.slice(1) : s).split(".");
    const integer = whole.replace(/^0+/, "") || "0";
    const fraction = tail.replace(/0+$/, "");
    return {
      negative: negative && (integer !== "0" || !!fraction),
      integer,
      fraction,
    };
  };
  const x = parts(a),
    y = parts(b);
  if (x.negative !== y.negative) return x.negative ? -1 : 1;
  let order = Math.sign(x.integer.length - y.integer.length);
  if (!order && x.integer !== y.integer) order = x.integer > y.integer ? 1 : -1;
  if (!order) {
    const length = Math.max(x.fraction.length, y.fraction.length);
    const left = x.fraction.padEnd(length, "0"),
      right = y.fraction.padEnd(length, "0");
    order = left === right ? 0 : left > right ? 1 : -1;
  }
  return x.negative ? -order : order;
}

/** Sample lines while keeping every histogram bar and its original candle index. */
export function samplePdfSeries(
  points: Indicator[],
  key: string,
  descriptor: SeriesDescriptor,
): PdfSeries {
  let count = 0,
    last: string | null = null,
    min: string | null = null,
    max: string | null = null;
  let run = 0,
    inside = false;
  const size =
    descriptor.style === "histogram" || binaryDescriptor(descriptor)
      ? 1
      : Math.max(1, Math.ceil(points.length / PDF_TIME_BUCKETS));
  const samples: PlotSample[] = [],
    buckets: PlotBucket[] = [];
  for (let start = 0; start < points.length; start += size) {
    let first: PlotSample | undefined,
      final: PlotSample | undefined,
      lo: PlotSample | undefined,
      hi: PlotSample | undefined;
    for (let i = start; i < Math.min(points.length, start + size); i++) {
      const raw = points[i].values[key];
      if (raw === null) {
        inside = false;
        continue;
      }
      const value = Number(raw);
      if (
        !Number.isFinite(value) ||
        (value === 0 && !/^-?0+(?:\.0+)?$/.test(raw))
      )
        throw new Error(
          "Uma série excede a precisão numérica disponível no gráfico PDF. Use CSV/JSON.",
        );
      if (
        descriptor.unit === "timestamp_ms" &&
        (!/^\d+$/.test(raw) ||
          !Number.isSafeInteger(value) ||
          !Number.isFinite(new Date(value).getTime()))
      )
        throw new Error("Timestamp de origem inválido para o PDF.");
      if (!inside) {
        run++;
        inside = true;
      }
      count++;
      last = raw;
      if (min === null || compareOriginal(raw, min) < 0) min = raw;
      if (max === null || compareOriginal(raw, max) > 0) max = raw;
      const point = { index: i, value, run };
      first ??= point;
      final = point;
      if (!lo || value < lo.value) lo = point;
      if (!hi || value > hi.value) hi = point;
    }
    const selected = [first, lo, hi, final].filter((p): p is PlotSample => !!p);
    samples.push(
      ...[...new Map(selected.map((p) => [p.index, p])).values()].sort(
        (a, b) => a.index - b.index,
      ),
    );
    buckets.push({
      from: start,
      to: Math.min(points.length - 1, start + size - 1),
      min: lo?.value ?? null,
      max: hi?.value ?? null,
    });
  }
  return { key, descriptor, count, min, max, last, samples, buckets };
}

export function prepareAnalysisPdf(
  run: Run,
  dataset: Dataset,
  points: Indicator[],
  candles: Candle[],
): AnalysisPdfModel {
  validateAnalysisSeries(run, dataset, points);
  if (
    candles.length !== points.length ||
    candles.some((c, i) => c.open_time_ms !== points[i].open_time_ms)
  )
    throw new Error(
      "Os candles e as séries da análise estão incompletos ou desalinhados.",
    );
  return prepareIndicatorPanels(run.series_metadata!, dataset, points);
}

/** Shared vector model for already validated analysis/backtest series. */
export function prepareIndicatorPanels(
  metadata: Record<string, SeriesDescriptor>,
  dataset: Dataset,
  points: Indicator[],
): AnalysisPdfModel {
  const keys = Object.keys(metadata);
  const groups = new Map<
      string,
      { pane: string; unit: string; series: PdfSeries[] }
    >(),
    origins: PdfSeries[] = [];
  for (const key of keys) {
    const descriptor = metadata[key];
    if (
      !descriptor.label ||
      !descriptor.pane ||
      !descriptor.unit ||
      !["line", "histogram"].includes(descriptor.style)
    )
      throw new Error("Metadados de apresentação inválidos para o PDF.");
    const series = samplePdfSeries(points, key, descriptor);
    if (descriptor.unit === "timestamp_ms") {
      origins.push(series);
      continue;
    }
    const id = JSON.stringify([descriptor.pane, descriptor.unit]);
    if (!groups.has(id))
      groups.set(id, {
        pane: descriptor.pane,
        unit: descriptor.unit,
        series: [],
      });
    groups.get(id)!.series.push(series);
  }
  const candleGroups = volumeCandleGroups(points, metadata);
  const panels: PdfPanel[] = [];
  for (const group of groups.values()) {
    // Keep each OHLC quartet together, even with shuffled metadata or other outputs.
    const chunks: PdfSeries[][] = [];
    const handled = new Set<string>();
    for (const item of group.series) {
      if (handled.has(item.key)) continue;
      const candleGroup = candleGroups.find((g) => g.keys.includes(item.key));
      const block = candleGroup
        ? candleGroup.keys.map(
            (key) => group.series.find((s) => s.key === key)!,
          )
        : [item];
      if (candleGroup) {
        block.forEach((s) => (s.candlePart = true));
        block[0].candleGroup = candleGroup;
      }
      block.forEach((s) => handled.add(s.key));
      if (!chunks.length || chunks.at(-1)!.length + block.length > 4)
        chunks.push([]);
      chunks.at(-1)!.push(...block);
    }
    for (const series of chunks) {
      let lo = Infinity,
        hi = -Infinity;
      for (const s of series) {
        if (s.count) {
          lo = Math.min(lo, Number(s.min));
          hi = Math.max(hi, Number(s.max));
        }
        const bounds = s.descriptor.bounds;
        if (bounds) {
          if (
            bounds.length !== 2 ||
            !bounds.every(Number.isFinite) ||
            bounds[0] >= bounds[1]
          )
            throw new Error("Limites de escala inválidos para o PDF.");
          if (s.count) {
            lo = Math.min(lo, bounds[0]);
            hi = Math.max(hi, bounds[1]);
          }
        }
        if (s.count && s.descriptor.style === "histogram") {
          lo = Math.min(lo, 0);
          hi = Math.max(hi, 0);
        }
      }
      let range: [number, number] | null = null;
      if (Number.isFinite(lo) && Number.isFinite(hi)) {
        if (lo === hi) {
          const padding = Math.abs(lo) * 0.04 || 1;
          lo -= padding;
          hi += padding;
        }
        if (!Number.isFinite(hi - lo) || hi <= lo)
          throw new Error(
            "A escala da série excede o gráfico PDF. Use CSV/JSON.",
          );
        range = [lo, hi];
      }
      panels.push({ pane: group.pane, unit: group.unit, series, range });
    }
  }
  return {
    panels,
    origins,
    points: points.length,
    times: points.map((point) => point.open_time_ms),
    first: points[0].open_time_ms,
    last: points.at(-1)!.open_time_ms,
    baseAsset: dataset.base_asset,
    quoteAsset: dataset.quote_asset,
  };
}

/** Use the screen's placement rules and the original OHLCV volume in reports. */
export function prepareReportPanels(
  run: Run,
  dataset: Dataset,
  points: Indicator[],
  candles: Candle[],
  original: AnalysisPdfModel,
  volumeEnabled = false,
): AnalysisPdfModel {
  const metadata: Record<string, SeriesDescriptor> = {};
  const references = new Map<string, number>();
  const calendarKeys = calendarSeriesKeys(run);
  const hasVolume = candles.some(
    (c) =>
      c.base_volume != null &&
      Number.isFinite(Number(c.base_volume)) &&
      Number(c.base_volume) >= 0,
  );
  let volumeKey = "candle_volume";
  const source = [
    ...original.panels.flatMap((panel) => panel.series),
    ...original.origins,
  ];
  while (source.some((series) => series.key === volumeKey))
    volumeKey = "_" + volumeKey;
  const snapshot = {
    ...run,
    series_metadata: Object.fromEntries(
      source.map((s) => [s.key, s.descriptor]),
    ),
  };
  const showVolume = volumeEnabled && hasVolume;
  for (const series of source) {
    if (calendarKeys.has(series.key)) continue;
    const layout = chartSeriesLayout(series.key, snapshot, candles, hasVolume);
    if (layout.hidden && series.descriptor.unit !== "timestamp_ms") continue;
    if (layout.referenceLevel !== undefined)
      references.set(series.key, layout.referenceLevel);
    metadata[series.key] = {
      ...layout.presentation,
      pane: layout.sharedVolume
        ? "volume_bars"
        : (layout.separatePane ?? layout.presentation.pane),
    };
  }
  if (showVolume)
    metadata[volumeKey] = {
      label: `Volume por candle (${dataset.base_asset})`,
      unit: "volume",
      pane: "volume_bars",
      style: "histogram",
    };
  const normalized = points.map((point, index) => ({
    open_time_ms: point.open_time_ms,
    values: Object.fromEntries(
      Object.keys(metadata).map((key) => [
        key,
        showVolume && key === volumeKey
          ? candles[index].base_volume != null &&
            Number.isFinite(Number(candles[index].base_volume)) &&
            Number(candles[index].base_volume) >= 0
            ? candles[index].base_volume
            : null
          : (point.values[key] ?? null),
      ]),
    ),
  }));
  const model = prepareIndicatorPanels(metadata, dataset, normalized);
  const colors = new Map(
    [...new Set(points.flatMap((point) => Object.keys(point.values)))].map(
      (key, index) => [
        key,
        PDF_SERIES_COLORS[index % PDF_SERIES_COLORS.length],
      ],
    ),
  );
  for (const panel of model.panels)
    for (const series of panel.series) {
      series.color = colors.get(series.key);
      const referenceLevel = references.get(series.key);
      if (referenceLevel !== undefined) series.referenceLevel = referenceLevel;
    }
  const base = model.panels.find(
    (p) => p.pane === "volume_bars" && p.unit === "volume",
  );
  const quote = model.panels.find(
    (p) => p.pane === "volume_bars" && p.unit === "quote_currency",
  );
  if (base && quote) {
    base.secondary = quote;
    model.panels = model.panels.filter((p) => p !== quote);
  }
  base?.series.sort(
    (a, b) => Number(b.key === volumeKey) - Number(a.key === volumeKey),
  );
  const volume = base?.series.find((s) => s.key === volumeKey);
  if (volume)
    volume.barColors = volume.buckets.map((bucket) =>
      Number(candles[bucket.to].close) >= Number(candles[bucket.from].open)
        ? PDF_HISTOGRAM_COLORS.positive
        : PDF_HISTOGRAM_COLORS.negative,
    );
  model.panels.sort(
    (a, b) =>
      Number(b.pane === "volume_bars") - Number(a.pane === "volume_bars"),
  );
  return model;
}

/** Resolve visual references from the same run/selection parameters used by the chart. */
export function configurePdfSeries(model: AnalysisPdfModel, run: Run) {
  const selections = analysisSelections(run);
  for (const panel of model.panels) {
    for (const s of [...panel.series, ...(panel.secondary?.series ?? [])]) {
      const context = indicatorContext(run, s.key);
      const selection = selections.find((item) =>
        s.key.startsWith(item.key + "__"),
      );
      const parameters = selection?.parameters ?? context.parameters;
      s.dailyBlocked = context.indicatorKey === "daily_blocked";
      s.stepped =
        binaryDescriptor(s.descriptor) ||
        ["daily_peak", "daily_blocked"].includes(context.indicatorKey);
      s.thresholds = (s.descriptor.threshold_parameters ?? []).flatMap(
        (label) => {
          const raw = parameters[label];
          if (raw == null || raw === "") return [];
          const value = Number(raw);
          return Number.isFinite(value) ? [{ label, value }] : [];
        },
      );
    }
  }
}

export function drawPdfThresholds(
  doc: jsPDF,
  series: PdfSeries[],
  py: (value: number) => number,
  left: number,
  width: number,
  range: [number, number],
) {
  const seen = new Set<string>();
  for (const s of series)
    for (const threshold of s.thresholds ?? []) {
      const key = JSON.stringify(threshold);
      if (
        seen.has(key) ||
        threshold.value < range[0] ||
        threshold.value > range[1]
      )
        continue;
      seen.add(key);
      doc.saveGraphicsState();
      const y = py(threshold.value);
      doc
        .setDrawColor("#648d28")
        .setLineWidth(0.2)
        .setLineDashPattern([1, 1], 0)
        .line(left, y, left + width, y);
      doc
        .setTextColor("#46651c")
        .setFontSize(6)
        .text(`${threshold.label}: ${threshold.value}`, left + 1, y - 1);
      doc.restoreGraphicsState();
    }
}

const plain = (value: string) =>
  value
    .replace(/[−–—]/g, "-")
    .replace(/Δ/g, "Delta")
    .replace(/σ/g, "sigma")
    .replace(/→/g, "->")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/×/g, "x")
    .replace(/…/g, "...");
const stamp = (ms: number) =>
  new Date(ms).toISOString().slice(0, 16).replace("T", " ");
const axis = (value: number) =>
  value !== 0 && (Math.abs(value) >= 1e7 || Math.abs(value) < 1e-4)
    ? value.toExponential(3)
    : value.toLocaleString("pt-BR", { maximumSignificantDigits: 5 });

/** Only price overlays share the candle scale; oscillators keep their own pane. */
export function isPdfPriceOverlay(panel: PdfPanel) {
  return (
    panel.series.some((series) => series.count > 0) &&
    panel.pane === "price" &&
    panel.unit === "price" &&
    panel.series.every((series) => series.descriptor.style === "line")
  );
}

export function drawPdfSeries(
  doc: jsPDF,
  series: PdfSeries[],
  px: (index: number) => number,
  py: (value: number) => number,
  width: number,
  style?: {
    subtle: boolean;
    connectWhitespace?: boolean;
    colorOffset?: number;
  },
) {
  series.forEach((series, index) => {
    if (series.candlePart) {
      const group = series.candleGroup;
      if (!group) return;
      const count = group.candles.length;
      const spacing = count > 1 ? Math.abs(px(1) - px(0)) : width;
      const bodyWidth = Math.min(3, spacing * 0.65);
      doc.setLineWidth(Math.min(0.2, bodyWidth / 2));
      for (const candle of group.candles) {
        if (candle.open === undefined) continue;
        const color = candle.close! >= candle.open ? "#13dfbe" : "#ff626e";
        const x = px(candle.index);
        // Keep the first/last bodies within the frame without shifting their wicks.
        const bodyX = Math.max(
          px(0),
          Math.min(x - bodyWidth / 2, px(count - 1) - bodyWidth),
        );
        doc.setDrawColor(color).setFillColor(color);
        doc.line(x, py(candle.high!), x, py(candle.low!));
        const top = Math.min(py(candle.open), py(candle.close!));
        const height = Math.abs(py(candle.open) - py(candle.close!));
        if (height === 0) doc.line(bodyX, top, bodyX + bodyWidth, top);
        else doc.rect(bodyX, top, bodyWidth, height, "F");
      }
      return;
    }
    const original =
      series.color ??
      PDF_SERIES_COLORS[
        (index + (style?.colorOffset ?? 0)) % PDF_SERIES_COLORS.length
      ];
    const color = style?.subtle ? pdfMutedColor(original) : original;
    doc
      .setDrawColor(color)
      .setFillColor(color)
      .setLineWidth(style?.subtle ? 0.35 : 0.4);
    if (series.descriptor.style === "histogram") {
      const positiveColor =
        series.descriptor.pane === "volume_bars"
          ? color
          : PDF_HISTOGRAM_COLORS.positive;
      for (const [bucketIndex, b] of series.buckets.entries()) {
        if (b.min === null || b.max === null) continue;
        const bucketColor = series.barColors?.[bucketIndex];
        const x = px((b.from + b.to) / 2),
          bw = Math.min(3, (width / series.buckets.length) * 0.6);
        const bodyX =
          series.buckets.length === 1
            ? x - bw / 2
            : Math.max(
                px(0),
                Math.min(x - bw / 2, px(series.buckets.length - 1) - bw),
              );
        doc.setLineWidth(Math.min(0.2, bw / 2));
        if (b.min === 0 && b.max === 0)
          doc
            .setDrawColor(bucketColor ?? positiveColor)
            .line(bodyX, py(0), bodyX + bw, py(0));
        for (const value of [b.min < 0 ? b.min : 0, b.max > 0 ? b.max : 0])
          if (value !== 0) {
            // Each bucket is one candle: keep its sign at its original time.
            doc
              .setFillColor(
                bucketColor ??
                  (value < 0 ? PDF_HISTOGRAM_COLORS.negative : positiveColor),
              )
              .rect(
                bodyX,
                Math.min(py(0), py(value)),
                bw,
                Math.abs(py(value) - py(0)),
                "F",
              );
          }
      }
    } else {
      series.samples.forEach((point, i) => {
        const previous = series.samples[i - 1];
        if (series.dailyBlocked) {
          const color =
            point.value === 1
              ? PDF_STATE_COLORS.blocked
              : PDF_STATE_COLORS.allowed;
          doc.setDrawColor(color).setFillColor(color);
        }
        // Chart price overlays treat missing observations as whitespace and
        // connect the valid values. Keep the same presentation in the PDF.
        if (
          previous &&
          (previous.run === point.run || style?.connectWhitespace)
        )
          if (series.stepped) {
            if (series.dailyBlocked)
              doc.setDrawColor(
                previous.value === 1
                  ? PDF_STATE_COLORS.blocked
                  : PDF_STATE_COLORS.allowed,
              );
            doc.line(
              px(previous.index),
              py(previous.value),
              px(point.index),
              py(previous.value),
            );
            if (series.dailyBlocked)
              doc.setDrawColor(
                point.value === 1
                  ? PDF_STATE_COLORS.blocked
                  : PDF_STATE_COLORS.allowed,
              );
            doc.line(
              px(point.index),
              py(previous.value),
              px(point.index),
              py(point.value),
            );
          } else
            doc.line(
              px(previous.index),
              py(previous.value),
              px(point.index),
              py(point.value),
            );
        else
          doc.circle(
            px(point.index),
            py(point.value),
            style?.subtle ? 0.15 : 0.35,
            "F",
          );
      });
    }
  });
}

/** Vector panels, independent from the visible viewport; the parent owns headers/footers. */
export function drawAnalysisPdf(
  doc: jsPDF,
  model: AnalysisPdfModel,
  newPage: () => void,
  tradeMarkers: PdfTradeMarker[] = [],
  layout?: {
    firstPanelY?: number;
    overlayStatisticsY?: number;
    selectedTimeWindow?: TimeWindowRange;
    timeWindowClipped?: boolean;
  },
) {
  const margin = 14,
    width = doc.internal.pageSize.getWidth(),
    bottom = doc.internal.pageSize.getHeight() - 20;
  const text = (value: string, x: number, y: number, size = 8) => {
    doc
      .setFont("helvetica", "normal")
      .setFontSize(size)
      .setTextColor("#182d3c")
      .text(plain(value), x, y);
  };
  const wrap = (value: string, x: number, y: number, w: number, size = 8) => {
    doc.setFontSize(size);
    const lines: string[] = doc.splitTextToSize(plain(value), w);
    lines.forEach((line, i) => text(line, x, y + i * 3.5, size));
    return lines.length * 3.5;
  };
  const rowTable = (
    heading: string,
    headers: string[],
    rows: string[][],
    widths: number[],
    initialY: number,
    colors?: string[],
  ) => {
    const prepared = preparePdfTableRows(doc, rows, widths, {
      fontSize: 7.5,
      cellPadding: 5,
      lineHeight: 3.5,
      rowPadding: 3,
      plain,
    });
    return drawPdfTableRows(prepared, {
      y: initialY,
      bottom,
      pageTop: 31,
      headerHeight: 12,
      keepFirstRow: true,
      newPage,
      header: (y) => {
        text(heading, margin, y, 10);
        y += 6;
        doc
          .setFillColor("#e9f0f3")
          .rect(margin, y - 4, width - margin * 2, 7, "F");
        let x = margin;
        headers.forEach((h, i) => {
          text(h, x + 2, y, 8);
          x += widths[i];
        });
        return y + 6;
      },
      row: (cells, index, y, height) => {
        if (colors)
          doc.setFillColor(colors[index]).rect(margin, y - 2, 1.2, 2, "F");
        let x = margin;
        cells.forEach((cell, i) => {
          cell.forEach((line, j) => text(line, x + 2, y + j * 3.5, 7.5));
          x += widths[i];
        });
        doc
          .setDrawColor("#d7e1e6")
          .setLineWidth(0.15)
          .line(margin, y + height - 2, width - margin, y + height - 2);
      },
    });
  };
  const units: Record<string, string> = {
    unclassified: "Unidade não classificada",
    price: `Preço (${model.quoteAsset})`,
    volume: `Volume (${model.baseAsset})`,
    quote_currency: `Volume financeiro (${model.quoteAsset})`,
    ratio: "Razão",
    index: "Índice",
    state: "Estado",
    percent: "Percentual (%)",
    rating: "Rating",
    bps: "Pontos-base",
    volume_force: "Força de volume",
    quantity: `Quantidade (${model.baseAsset})`,
  };
  const statistics = (panel: PdfPanel, panelIndex: number, top: number) =>
    rowTable(
      `Estatísticas dos indicadores - ${panelIndex + 1}/${model.panels.length}`,
      [
        "Série / coluna",
        "Válidos / total",
        "Mínimo (original)",
        "Máximo (original)",
        "Último válido (original)",
      ],
      [...panel.series, ...(panel.secondary?.series ?? [])].map((s) => [
        s.descriptor.label === s.key
          ? s.key
          : `${s.descriptor.label} (${s.key})`,
        `${s.count} / ${model.points}`,
        s.min ?? "Ausente",
        s.max ?? "Ausente",
        s.last ?? "Ausente",
      ]),
      [94, 27, 49, 49, width - margin * 2 - 219],
      top,
      [...panel.series, ...(panel.secondary?.series ?? [])].map((s, i) =>
        s.dailyBlocked
          ? s.last === "1"
            ? PDF_STATE_COLORS.blocked
            : PDF_STATE_COLORS.allowed
          : s.barColors ||
              (s.descriptor.style === "histogram" &&
                s.descriptor.pane !== "volume_bars")
            ? PDF_HISTOGRAM_COLORS.positive
            : layout?.overlayStatisticsY !== undefined &&
                isPdfPriceOverlay(panel)
              ? pdfMutedColor(
                  s.color ?? PDF_SERIES_COLORS[i % PDF_SERIES_COLORS.length],
                )
              : (s.color ?? PDF_SERIES_COLORS[i % PDF_SERIES_COLORS.length]),
      ),
    );
  let contentY: number | undefined;
  const overlayY = layout?.overlayStatisticsY;
  const overlayStatistics = (top: number) => {
    let end = top;
    model.panels.forEach((panel, index) => {
      if (isPdfPriceOverlay(panel)) end = statistics(panel, index, end) + 6;
    });
    return end;
  };
  if (overlayY !== undefined && layout?.firstPanelY === undefined)
    contentY = overlayStatistics(overlayY);
  const firstChartPanelIndex = model.panels.findIndex(
    (panel) => overlayY === undefined || !isPdfPriceOverlay(panel),
  );
  model.panels.forEach((panel, panelIndex) => {
    if (layout?.overlayStatisticsY !== undefined && isPdfPriceOverlay(panel))
      return;
    const volumeTitle = panel.series.some((s) => s.barColors)
      ? "Volume por candle e indicadores"
      : "Indicadores de volume";
    const panelUnit =
      panel.unit === "quote_currency" && panel.pane !== "volume_bars"
        ? `Moeda de cotação (${model.quoteAsset})`
        : (units[panel.unit] ?? panel.unit);
    const description = panel.secondary
      ? `${volumeTitle} | Eixo esquerdo: ${units[panel.secondary.unit] ?? panel.secondary.unit} | Eixo direito: ${panelUnit}`
      : `${panel.pane === "price" ? "Indicadores de preço" : panel.pane === "volume_bars" ? volumeTitle : [...new Set(panel.series.map((s) => s.descriptor.label))].join(" / ")} | Unidade: ${panelUnit}${panel.series.some((s) => s.dailyBlocked) ? " | 0 liberado / 1 bloqueado" : ""}`;
    let inline =
      layout?.firstPanelY !== undefined && panelIndex === firstChartPanelIndex;
    doc.setFontSize(7);
    const inlineDescriptionHeight =
      doc.splitTextToSize(plain(description), width - margin * 2).length * 3.5;
    if (
      inline &&
      layout!.firstPanelY! +
        9 +
        inlineDescriptionHeight +
        pdfPaneHeight(pdfPanelKind(panel), true) +
        14 >
        bottom
    )
      inline = false;
    if (!inline) newPage();
    const headingY = inline ? layout!.firstPanelY! : 31;
    text(
      `Indicadores técnicos - ${panelIndex + 1}/${model.panels.length}`,
      margin,
      headingY,
      inline ? 10 : 12,
    );
    const descriptionHeight = wrap(
      description,
      margin,
      headingY + 7,
      width - margin * 2,
      inline ? 7 : 9,
    );
    if (!inline)
      text(
        `${model.points} pontos | ${layout?.timeWindowClipped ? "Janela selecionada em UTC" : "Período completo em UTC"} | ${pdfPanelKind(panel) === "state" ? "Estados: todas as observações e transições" : panel.series.every((s) => s.candlePart || s.descriptor.style === "histogram") ? "Barras individuais por candle" : `Linhas: até ${PDF_TIME_BUCKETS} faixas; histogramas individuais`}${pdfTimeWindowBounds(model.times, layout?.selectedTimeWindow, 0, 1) ? " | Contorno pontilhado: janela selecionada" : ""}`,
        margin,
        headingY + 10 + descriptionHeight,
        8,
      );
    const left = margin + (layout ? 24 : 25),
      top = headingY + (inline ? 9 : 18) + descriptionHeight,
      w = width - margin - left - (panel.secondary ? 20 : 0),
      h = pdfPaneHeight(pdfPanelKind(panel), inline);
    const px = (index: number) =>
      left + (model.points === 1 ? 0.5 : index / (model.points - 1)) * w;
    doc.setDrawColor("#9cafb9").setLineWidth(0.2).rect(left, top, w, h);
    drawPdfExecutionLines(doc, tradeMarkers, px, top, h);
    if (panel.range) {
      const [min, max] = panel.range,
        py = (v: number) => top + h - 3 - ((v - min) / (max - min)) * (h - 6);
      const levels =
        pdfPanelKind(panel) === "state"
          ? [0, 1]
          : Array.from({ length: 5 }, (_, i) => min + ((max - min) * i) / 4);
      for (const v of levels) {
        doc
          .setDrawColor("#e0e7eb")
          .setLineWidth(0.15)
          .line(left, py(v), left + w, py(v));
        text(
          panel.series.every((s) => s.dailyBlocked)
            ? v === 0
              ? "Liberado"
              : "Bloqueado"
            : axis(v),
          panel.secondary ? left + w + 2 : margin,
          py(v) + 1,
          7,
        );
      }
      const references = new Set(
        panel.series
          .filter((series) => series.count > 0)
          .map((series) => series.referenceLevel)
          .filter((value): value is number => value !== undefined),
      );
      for (const value of references) {
        if (value < min || value > max) continue;
        doc.saveGraphicsState();
        doc
          .setDrawColor("#7b8790")
          .setLineWidth(0.25)
          .setLineDashPattern([1, 1], 0)
          .line(left, py(value), left + w, py(value));
        doc.restoreGraphicsState();
        text(
          value === 0 ? "Zero" : axis(value),
          left + w - 10,
          py(value) - 1,
          7,
        );
      }
      drawPdfThresholds(doc, panel.series, py, left, w, panel.range);
      drawPdfSeries(doc, panel.series, px, py, w);
    } else
      text(
        "Sem valores válidos neste período.",
        left + 8,
        top + h / 2,
        inline ? 8 : 10,
      );
    if (panel.secondary?.range) {
      const [min, max] = panel.secondary.range;
      const py = (v: number) =>
        top + h - 3 - ((v - min) / (max - min)) * (h - 6);
      for (let i = 0; i <= 4; i++) {
        const value = min + ((max - min) * i) / 4;
        text(axis(value), margin, py(value) + 1, 7);
      }
      drawPdfThresholds(
        doc,
        panel.secondary.series,
        py,
        left,
        w,
        panel.secondary.range,
      );
      drawPdfSeries(doc, panel.secondary.series, px, py, w, {
        subtle: false,
        colorOffset: panel.series.length,
      });
    }
    drawPdfTimeWindow(
      doc,
      model.times,
      layout?.selectedTimeWindow,
      left,
      top,
      w,
      h,
    );
    // Mark time rather than execution price: RSI, volume and MACD use other units.
    const markerOffsets = new Map<string, number>();
    for (const marker of tradeMarkers) {
      const x = px(marker.index);
      const buy = marker.side === "BUY";
      const { halfWidth, height, strength } = PDF_TRADE_MARKER_STYLE;
      const color = pdfMutedColor(marker.color, strength);
      const key = `${marker.index}:${marker.side}`;
      const offset = markerOffsets.get(key) ?? 0;
      markerOffsets.set(key, offset + 2);
      doc.setFillColor(color);
      const tip = buy ? top + h - 3 - offset : top + 3 + offset;
      const base = tip + (buy ? height : -height);
      doc.triangle(x, tip, x - halfWidth, base, x + halfWidth, base, "F");
    }
    text(stamp(model.first), left, top + h + 6, 7);
    doc
      .setFontSize(7)
      .text(stamp(model.last), left + w, top + h + 6, { align: "right" });
    const signedHistogram = [
      ...panel.series,
      ...(panel.secondary?.series ?? []),
    ].some(
      (series) =>
        series.count > 0 &&
        series.descriptor.style === "histogram" &&
        !series.barColors,
    );
    if (signedHistogram) {
      const y = top + h + (inline ? 10 : 19);
      const sharedVolume = panel.pane === "volume_bars";
      const histogramIndex = panel.series.findIndex(
        (series) =>
          series.descriptor.style === "histogram" && !series.barColors,
      );
      const positiveColor = sharedVolume
        ? (panel.series[histogramIndex]?.color ??
          PDF_SERIES_COLORS[
            Math.max(0, histogramIndex) % PDF_SERIES_COLORS.length
          ])
        : PDF_HISTOGRAM_COLORS.positive;
      const negativeOffset = sharedVolume ? 51 : 31;
      doc.setFillColor(positiveColor).rect(margin, y - 2, 2, 2, "F");
      text(
        sharedVolume ? "Positivo / zero: cor da série" : "Positivo / zero",
        margin + 4,
        y,
        7,
      );
      doc
        .setFillColor(PDF_HISTOGRAM_COLORS.negative)
        .rect(margin + negativeOffset, y - 2, 2, 2, "F");
      text("Negativo", margin + negativeOffset + 4, y, 7);
    }
    if (!inline) {
      text(
        pdfPanelKind(panel) === "state"
          ? "Estados em degraus: observações e transições individuais preservadas; lacunas não são ligadas."
          : panel.series.some((s) => s.candlePart)
            ? "Candles OHLC: alta em verde; baixa em vermelho. Valores individuais e lacunas preservados."
            : "Linhas: primeiro/mínimo/máximo/último por faixa; lacunas não são ligadas. Histogramas: uma barra por candle, sem agrupamento.",
        margin,
        top + h + 13,
        7,
      );
      if (tradeMarkers.length)
        drawPdfTradeLegend(doc, top + h + 19 + (signedHistogram ? 6 : 0));
      contentY =
        statistics(
          panel,
          panelIndex,
          top + h + (tradeMarkers.length ? 28 : 22) + (signedHistogram ? 6 : 0),
        ) + 6;
    } else {
      contentY = statistics(panel, panelIndex, top + h + 14) + 6;
    }
    if (
      overlayY !== undefined &&
      layout?.firstPanelY !== undefined &&
      panelIndex === firstChartPanelIndex
    )
      contentY = overlayStatistics(contentY);
  });
  if (model.origins.length) {
    if (contentY === undefined) {
      newPage();
      contentY = 31;
    }
    const endY = rowTable(
      "Origens temporais - sem escala de preço",
      ["Série / coluna", "Válidos / total", "Último UTC ms", "Último UTC"],
      model.origins.map((s) => [
        `${s.descriptor.label}\n${s.key}`,
        `${s.count} / ${model.points}`,
        s.last ?? "Ausente",
        s.last === null ? "Ausente" : new Date(Number(s.last)).toISOString(),
      ]),
      [110, 30, 54, width - margin * 2 - 194],
      contentY,
    );
    if (endY + 7 <= bottom)
      text(
        "Timestamps preservados nas séries completas CSV/JSON; último valor válido acima.",
        margin,
        endY + 5,
        8,
      );
  }
}
