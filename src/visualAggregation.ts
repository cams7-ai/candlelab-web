import type { Candle } from "./types";
import { aggregateVisualCandles } from "./visualCandles";
/** Large aggregations run outside the UI thread; changing intervals never fetches candles. */
export async function prepareVisualCandles(
  candles: Candle[],
  sourceMs: number,
  targetMs: number,
  signal: AbortSignal,
): Promise<Candle[]> {
  if (sourceMs === targetMs) return candles;
  if (candles.length < 5000)
    return aggregateVisualCandles(candles, sourceMs, targetMs);
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./visualCandles.worker.ts", import.meta.url),
      { type: "module" },
    );
    const cleanup = () => {
      worker.terminate();
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanup();
      reject(new DOMException("Cancelado", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
    worker.onmessage = (event) => {
      cleanup();
      resolve(event.data as Candle[]);
    };
    worker.onerror = () => {
      cleanup();
      reject(new Error("Não foi possível agregar os candles auxiliares."));
    };
    if (signal.aborted) {
      abort();
      return;
    }
    worker.postMessage({ candles, sourceMs, targetMs });
  });
}
