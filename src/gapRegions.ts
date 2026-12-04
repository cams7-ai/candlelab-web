import type { Candle } from "./types";
import { scaledCandlePrice } from "./candlePrice";
export interface GapRegion {
  from: number;
  to: number;
  lower: string;
  upper: string;
  up: boolean;
  active: boolean;
}
interface Tracked {
  region: GapRegion;
  key: bigint;
}
class Heap {
  private values: Tracked[] = [];
  constructor(private above: (a: Tracked, b: Tracked) => boolean) {}
  peek() {
    return this.values[0];
  }
  push(value: Tracked) {
    let i = this.values.length;
    this.values.push(value);
    while (i) {
      const parent = (i - 1) >>> 1;
      if (!this.above(value, this.values[parent])) break;
      this.values[i] = this.values[parent];
      i = parent;
      this.values[i] = value;
    }
  }
  pop() {
    const first = this.values[0],
      last = this.values.pop();
    if (!last || !this.values.length) return first;
    this.values[0] = last;
    let i = 0;
    for (;;) {
      let next = i;
      const left = i * 2 + 1,
        right = left + 1;
      if (
        left < this.values.length &&
        this.above(this.values[left], this.values[next])
      )
        next = left;
      if (
        right < this.values.length &&
        this.above(this.values[right], this.values[next])
      )
        next = right;
      if (next === i) break;
      [this.values[i], this.values[next]] = [this.values[next], this.values[i]];
      i = next;
    }
    return first;
  }
}
/** Exact comparisons and O(N log N) lifetime tracking; no price/volume transformation. */
export function gapRegions(candles: Candle[]): GapRegion[] {
  const result: GapRegion[] = [],
    up = new Heap((a, b) => a.key > b.key),
    down = new Heap((a, b) => a.key < b.key);
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i],
      previous = candles[i - 1],
      low = scaledCandlePrice(c.low),
      high = scaledCandlePrice(c.high),
      priorLow = scaledCandlePrice(previous.low),
      priorHigh = scaledCandlePrice(previous.high);
    if (
      low === null ||
      high === null ||
      priorLow === null ||
      priorHigh === null
    )
      return [];
    while (up.peek() && up.peek().key >= low) {
      const gap = up.pop()!.region;
      gap.active = false;
      gap.to = i;
    }
    while (down.peek() && down.peek().key <= high) {
      const gap = down.pop()!.region;
      gap.active = false;
      gap.to = i;
    }
    if (low > priorHigh) {
      const region = {
        from: i - 0.5,
        to: candles.length - 0.5,
        lower: previous.high,
        upper: c.low,
        up: true,
        active: true,
      };
      result.push(region);
      up.push({ region, key: priorHigh });
    } else if (high < priorLow) {
      const region = {
        from: i - 0.5,
        to: candles.length - 0.5,
        lower: c.high,
        upper: previous.low,
        up: false,
        active: true,
      };
      result.push(region);
      down.push({ region, key: priorLow });
    }
  }
  return result;
}
