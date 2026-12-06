import type { jsPDF } from "jspdf";
import type { TimeWindowRange } from "./types";

export function validPdfTimeWindow(
  range?: TimeWindowRange,
): range is TimeWindowRange {
  return (
    !!range &&
    Number.isSafeInteger(range.start_time_ms) &&
    Number.isSafeInteger(range.end_time_ms) &&
    range.start_time_ms >= 0 &&
    range.end_time_ms >= range.start_time_ms
  );
}

/** Inclusive candle-open selection, aligned to the original axis even after OHLC aggregation. */
export function pdfTimeWindowBounds(
  times: number[],
  range: TimeWindowRange | undefined,
  left: number,
  width: number,
  xAt: (index: number) => number = (index) =>
    left + (times.length === 1 ? 0.5 : index / (times.length - 1)) * width,
) {
  if (!validPdfTimeWindow(range) || !times.length) return;
  const first = times.findIndex((time) => time >= range.start_time_ms);
  if (first < 0 || times[first] > range.end_time_ms) return;
  let last = first;
  while (last + 1 < times.length && times[last + 1] <= range.end_time_ms)
    last++;
  const from = first === 0 ? left : (xAt(first - 1) + xAt(first)) / 2;
  const to =
    last === times.length - 1 ? left + width : (xAt(last) + xAt(last + 1)) / 2;
  return { from, to };
}

export function drawPdfTimeWindow(
  doc: jsPDF,
  times: number[],
  range: TimeWindowRange | undefined,
  left: number,
  top: number,
  width: number,
  height: number,
  xAt?: (index: number) => number,
) {
  const bounds = pdfTimeWindowBounds(times, range, left, width, xAt);
  if (!bounds) return false;
  const inset = 0.35;
  const boxWidth = Math.min(
    width - inset * 2,
    Math.max(1, bounds.to - bounds.from - inset * 2),
  );
  const boxLeft = Math.max(
    left + inset,
    Math.min(
      left + width - inset - boxWidth,
      (bounds.from + bounds.to - boxWidth) / 2,
    ),
  );
  doc.saveGraphicsState();
  doc.setDrawColor("#7443a0").setLineWidth(0.45).setLineCap("round");
  doc.setLineDashPattern([0.1, 1.2], 0);
  doc.rect(boxLeft, top + inset, boxWidth, height - inset * 2);
  doc.restoreGraphicsState();
  return true;
}
