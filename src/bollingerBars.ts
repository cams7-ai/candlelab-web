import {
  customSeriesDefaultOptions,
  type CustomData,
  type CustomSeriesOptions,
  type CustomSeriesWhitespaceData,
  type ICustomSeriesPaneRenderer,
  type ICustomSeriesPaneView,
  type PaneRendererCustomData,
  type PriceToCoordinateConverter,
  type Time,
  type CustomConflationContext,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
export interface BollingerBar extends CustomData<Time> {
  open: number;
  high: number;
  low: number;
  close: number;
}
export const BOLLINGER_WICK_COLOR = "#567caa40";
/** One shared device-pixel width for the complete range and the body. */
export class BollingerBars
  implements
    ICustomSeriesPaneView<Time, BollingerBar>,
    ICustomSeriesPaneRenderer
{
  private data: PaneRendererCustomData<Time, BollingerBar> | null = null;
  renderer(): ICustomSeriesPaneRenderer {
    return this;
  }
  update(data: PaneRendererCustomData<Time, BollingerBar>) {
    this.data = data;
  }
  defaultOptions(): CustomSeriesOptions {
    return { ...customSeriesDefaultOptions, color: BOLLINGER_WICK_COLOR };
  }
  priceValueBuilder(row: BollingerBar): [number, number, number] {
    return [row.low, row.high, row.close];
  }
  isWhitespace(
    row: BollingerBar | CustomSeriesWhitespaceData<Time>,
  ): row is CustomSeriesWhitespaceData<Time> {
    const data = row as Partial<BollingerBar>;
    return [data.open, data.high, data.low, data.close].some(
      (value) => typeof value !== "number" || !Number.isFinite(value),
    );
  }
  conflationReducer(
    a: CustomConflationContext<Time, BollingerBar>,
    b: CustomConflationContext<Time, BollingerBar>,
  ): BollingerBar {
    const [first, last] =
      a.index <= b.index ? [a.data, b.data] : [b.data, a.data];
    return {
      time: first.time,
      open: first.open,
      high: Math.max(first.high, last.high),
      low: Math.min(first.low, last.low),
      close: last.close,
    };
  }
  draw(target: CanvasRenderingTarget2D, converter: PriceToCoordinateConverter) {
    const data = this.data;
    if (
      !data?.visibleRange ||
      !Number.isFinite(data.barSpacing) ||
      data.barSpacing <= 0
    )
      return;
    target.useBitmapCoordinateSpace(
      ({ context, horizontalPixelRatio, verticalPixelRatio }) => {
        const width = Math.max(
          1,
          Math.round(
            data.barSpacing *
              Math.max(1, data.conflationFactor || 1) *
              0.62 *
              horizontalPixelRatio,
          ),
        );
        const from = Math.max(0, Math.floor(data.visibleRange!.from)),
          to = Math.min(data.bars.length, Math.ceil(data.visibleRange!.to));
        for (let i = from; i < to; i++) {
          const bar = data.bars[i],
            row = bar.originalData;
          const high = converter(row.high),
            low = converter(row.low),
            open = converter(row.open),
            close = converter(row.close);
          if (
            high === null ||
            low === null ||
            open === null ||
            close === null ||
            ![high, low, open, close, bar.x].every(Number.isFinite)
          )
            continue;
          const x =
            Math.round(bar.x * horizontalPixelRatio) - Math.floor(width / 2);
          const yHigh = Math.round(high * verticalPixelRatio),
            yLow = Math.round(low * verticalPixelRatio),
            yOpen = Math.round(open * verticalPixelRatio),
            yClose = Math.round(close * verticalPixelRatio);
          context.fillStyle = BOLLINGER_WICK_COLOR;
          context.fillRect(
            x,
            Math.min(yHigh, yLow),
            width,
            Math.max(1, Math.abs(yLow - yHigh) + 1),
          );
          context.fillStyle = row.close >= row.open ? "#13dfbe" : "#ff626e";
          context.fillRect(
            x,
            Math.min(yOpen, yClose),
            width,
            Math.max(1, Math.abs(yOpen - yClose) + 1),
          );
        }
      },
    );
  }
  destroy() {
    this.data = null;
  }
}
