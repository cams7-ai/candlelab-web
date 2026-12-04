import type { Candle } from "./types";
import { utcDayBoxes, UTC_DAY_MS, type UTCDayBox } from "./utcDayBoxes";
import { scaledCandlePrice, CANDLE_PRICE_SCALE } from "./candlePrice";
export type BoxPeriod = "day" | "week" | "month" | "quarter" | "year";
export const periodLabels: Record<BoxPeriod, string> = {
  day: "Dia",
  week: "Semana",
  month: "Mês",
  quarter: "Trimestre",
  year: "Ano",
};
function bounds(day: number, period: BoxPeriod): [number, number] {
  if (period === "day") return [day, day + 1];
  if (period === "week") {
    const start = Math.floor((day + 3) / 7) * 7 - 3;
    return [start, start + 7];
  }
  const d = new Date(day * UTC_DAY_MS),
    year = d.getUTCFullYear(),
    month =
      period === "year"
        ? 0
        : period === "quarter"
          ? Math.floor(d.getUTCMonth() / 3) * 3
          : d.getUTCMonth(),
    span = period === "year" ? 12 : period === "quarter" ? 3 : 1;
  return [
    Date.UTC(year, month, 1) / UTC_DAY_MS,
    Date.UTC(year, month + span, 1) / UTC_DAY_MS,
  ];
}
function halfEven(value: bigint, divisor: bigint) {
  let q = value / divisor;
  const r = value % divisor;
  if (r * 2n > divisor || (r * 2n === divisor && q % 2n !== 0n)) q++;
  return q;
}
function wire(value: bigint) {
  const fraction = (value % CANDLE_PRICE_SCALE)
    .toString()
    .padStart(12, "0")
    .replace(/0+$/, "");
  return (
    (value / CANDLE_PRICE_SCALE).toString() + (fraction ? "." + fraction : "")
  );
}
export function periodBoxes(
  candles: Candle[],
  period: BoxPeriod = "day",
  heikinAshi = false,
): UTCDayBox[] {
  const days = utcDayBoxes(candles);
  if (!days.length) return [];
  const result: UTCDayBox[] = [];
  const step = candles[0].close_time_ms - candles[0].open_time_ms + 1;
  for (const day of days) {
    const [start, end] = bounds(day.day, period);
    let box = result.at(-1);
    if (!box || box.day !== start) {
      box = { ...day, day: start };
      result.push(box);
    } else {
      box.lastIndex = day.lastIndex;
      box.last = day.last;
      box.count += day.count;
      box.close = day.close;
      if (scaledCandlePrice(day.high)! > scaledCandlePrice(box.high)!)
        box.high = day.high;
      if (scaledCandlePrice(day.low)! < scaledCandlePrice(box.low)!)
        box.low = day.low;
    }
    box.complete =
      box.first === start * UTC_DAY_MS &&
      box.last === end * UTC_DAY_MS - 1 &&
      box.count === ((end - start) * UTC_DAY_MS) / step;
  }
  if (!heikinAshi) return result;
  let previous: { open: bigint; close: bigint } | undefined;
  return result.map((box) => {
    const o = scaledCandlePrice(box.open)!,
      h = scaledCandlePrice(box.high)!,
      l = scaledCandlePrice(box.low)!,
      c = scaledCandlePrice(box.close)!;
    const close = halfEven(o + h + l + c, 4n),
      open = previous
        ? halfEven(previous.open + previous.close, 2n)
        : halfEven(o + c, 2n);
    previous = { open, close };
    return {
      ...box,
      open: wire(open),
      close: wire(close),
      high: wire([h, open, close].reduce((a, b) => (a > b ? a : b))),
      low: wire([l, open, close].reduce((a, b) => (a < b ? a : b))),
    };
  });
}
