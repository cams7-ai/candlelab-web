import type { jsPDF } from "jspdf";
import type { Candle, Dataset, Run, TradeEvent } from "./types";
import { candleIntervals } from "./candleIntervals";
import { markersForCandles } from "./chartMarkers";
import { chartTime } from "./chartMarkers";
import { usesPrimaryExecutionClock } from "./secondarySignals";
import { reportBars } from "./pdfCandles";
import { drawPdfExecutionLines, type PdfTradeMarker } from "./analysisPdf";
import { utc } from "./utils";

export interface SecondaryPdfSource {
  dataset: Dataset;
  candles: Candle[];
}

/** Use the saved source and native timestamps; never recalculate strategy signals. */
export function prepareSecondaryPdf(
  run: Run,
  source: SecondaryPdfSource,
  primaryWindow: Candle[],
  events: TradeEvent[],
  feeRate: string,
) {
  const { dataset, candles } = source;
  const intervalMs = candleIntervals[dataset.interval];
  if (
    dataset.id !== run.policy?.secondary_dataset_id ||
    dataset.interval !== run.policy.secondary_interval ||
    (run.policy.secondary_content_hash &&
      dataset.content_hash !== run.policy.secondary_content_hash)
  )
    throw new Error(
      "A fonte secundária não corresponde ao snapshot do processamento.",
    );
  if (
    !intervalMs ||
    !candles.length ||
    candles.length !== dataset.candle_count ||
    candles[0].open_time_ms !== dataset.first_open_time_ms ||
    candles.at(-1)!.open_time_ms !== dataset.last_open_time_ms ||
    candles.some(
      (c, i) =>
        !Number.isSafeInteger(c.open_time_ms) ||
        c.close_time_ms !== c.open_time_ms + intervalMs - 1 ||
        (i > 0 &&
          c.open_time_ms !== candles[i - 1].open_time_ms + intervalMs) ||
        ![c.open, c.high, c.low, c.close].every((v) =>
          Number.isFinite(Number(v)),
        ),
    )
  )
    throw new Error(
      "Os candles secundários estão incompletos ou desalinhados. Tente exportar novamente.",
    );
  if (!primaryWindow.length)
    throw new Error(
      "Nenhum candle principal disponível para alinhar o gráfico secundário.",
    );
  const start = primaryWindow[0].open_time_ms;
  const end = primaryWindow.at(-1)!.close_time_ms;
  const visible = candles.filter(
    (c) => c.open_time_ms >= start && c.open_time_ms <= end,
  );
  if (
    !visible.length ||
    visible[0].open_time_ms !== start ||
    visible.at(-1)!.close_time_ms !== end
  )
    throw new Error(
      "A fonte secundária não cobre integralmente a janela exportada.",
    );
  const indices = new Map<number, number>(
    visible.map((c, i) => [chartTime(c.open_time_ms), i]),
  );
  const project = (signals: boolean, fills: boolean): PdfTradeMarker[] =>
    markersForCandles(events, visible, signals, fills, feeRate, {
      signalOccurrence: true,
      executionOccurrence: usesPrimaryExecutionClock(run),
    }).map((marker) => ({
      index: indices.get(Number(marker.time))! + (marker.timeOffset ?? 0),
      side: marker.position === "belowBar" ? "BUY" : "SELL",
      color: marker.color,
    }));
  return {
    dataset,
    candles: visible,
    signals: project(true, false),
    guides: project(false, true),
  };
}

/** A dedicated page keeps fine-interval prices and signal markers readable. */
export function drawSecondaryPdf(
  doc: jsPDF,
  model: ReturnType<typeof prepareSecondaryPdf>,
) {
  const { dataset, candles, signals, guides } = model;
  const bars = reportBars(candles, 240);
  const left = 38,
    top = 51,
    height = 99;
  const width = doc.internal.pageSize.getWidth() - left - 14;
  const first = candles[0].open_time_ms;
  const end = candles.at(-1)!.close_time_ms + 1;
  const interval = candles[0].close_time_ms - first + 1;
  const xAtTime = (time: number) =>
    left + ((time - first) / (end - first)) * width;
  const px = (index: number) => xAtTime(first + (index + 0.5) * interval);
  const low = Math.min(...bars.map((b) => b.low)),
    high = Math.max(...bars.map((b) => b.high));
  const pad = (high - low || Math.abs(high) * 0.01 || 1) * 0.16;
  const min = low - pad,
    max = high + pad;
  const py = (price: number) =>
    top + height - ((price - min) / (max - min)) * height;
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor("#182d3c");
  doc.text(
    `${dataset.symbol} | ${dataset.interval} | Preço (${dataset.quote_asset}) | Tempo UTC`,
    left,
    42,
  );
  for (let i = 0; i <= 4; i++) {
    const level = min + ((max - min) * i) / 4;
    doc
      .setDrawColor("#dfe7eb")
      .setLineWidth(0.2)
      .line(left, py(level), left + width, py(level));
    doc
      .setFontSize(8)
      .text(
        level.toLocaleString("pt-BR", { maximumSignificantDigits: 7 }),
        14,
        py(level) + 1,
      );
  }
  // Guides share the fill colors and dash pattern used on the principal chart.
  // Execution coordinates use actual occurrence, with no half-candle displacement.
  drawPdfExecutionLines(
    doc,
    guides,
    (index) => xAtTime(first + index * interval),
    top,
    height,
  );
  const bodyWidth = Math.max(0.15, (width / bars.length) * 0.65);
  for (const bar of bars) {
    const x = xAtTime((bar.from + bar.to + interval) / 2);
    const color = bar.close >= bar.open ? "#087f65" : "#bf3545";
    doc.setDrawColor(color).setFillColor(color).setLineWidth(0.2);
    doc.line(x, py(bar.high), x, py(bar.low));
    doc.rect(
      x - bodyWidth / 2,
      Math.min(py(bar.open), py(bar.close)),
      bodyWidth,
      Math.max(0.25, Math.abs(py(bar.open) - py(bar.close))),
      "F",
    );
  }
  // Signals retain their native candle positions even when OHLC bars are grouped for print.
  const stacks = new Map<string, number>();
  for (const marker of signals) {
    const candle = candles[Math.floor(marker.index)];
    const buy = marker.side === "BUY";
    const key = `${marker.index}:${marker.side}`;
    const offset = stacks.get(key) ?? 0;
    stacks.set(key, offset + 1);
    const y = buy
      ? py(Number(candle.low)) + 2 + offset * 2
      : py(Number(candle.high)) - 2 - offset * 2;
    const x = px(marker.index),
      base = y + (buy ? 1.4 : -1.4);
    doc
      .setFillColor("#71808c")
      .triangle(x, y, x - 0.7, base, x + 0.7, base, "F");
  }
  [first, first + (end - first) / 2, candles.at(-1)!.open_time_ms].forEach(
    (time, i) => {
      doc
        .setTextColor("#182d3c")
        .setFontSize(8)
        .text(utc(time).slice(0, 16), xAtTime(time), top + height + 7, {
          align: i === 0 ? "left" : i === 2 ? "right" : "center",
        });
    },
  );
  const notes = [
    "Setas cinza: sinais de compra (abaixo) e venda (acima), sem recálculo da estratégia.",
    "Linhas verticais tracejadas: execuções registradas, nas cores do gráfico principal.",
    `Mesma janela do principal: ${utc(first)} até ${utc(end - 1)}.`,
    `${candles.length} candles em ${bars.length} barras OHLC${bars.some((b) => b.count > 1) ? " agregadas" : ""}; sinais preservados nos candles de origem.`,
  ];
  let y = top + height + 16;
  for (const note of notes) {
    const lines = doc.splitTextToSize(
      note,
      doc.internal.pageSize.getWidth() - 28,
    );
    doc.setTextColor("#182d3c").setFontSize(8).text(lines, 14, y);
    y += lines.length * 4 + 1;
  }
}
