import { aggregateVisualCandles } from "./visualCandles";
self.onmessage = (event) => {
  const { candles, sourceMs, targetMs } = event.data;
  self.postMessage(aggregateVisualCandles(candles, sourceMs, targetMs));
};
