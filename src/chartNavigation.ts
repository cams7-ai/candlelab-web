import type { IChartApi } from "lightweight-charts";
import type { Candle } from "./types";
type Window = { from: number; to: number };
type AxisWidths = { left: number; right: number };
// A finer chart may have thousands of bars in the same viewport as its primary.
export const synchronizedTimeScaleOptions = {
  minBarSpacing: 0.0001,
  // Axis measurement and responsive layout can resize the plot after its first fit.
  lockVisibleTimeRangeOnResize: true,
};
/** Exchange UTC time bounds, never logical candle indices across resolutions. */
export class ChartNavigation {
  range?: Window;
  private axisWidths?: AxisWidths;
  private axisListeners = new Set<(widths: AxisWidths) => void>();
  publishAxes(widths: AxisWidths, primary = true) {
    widths = {
      left: primary ? widths.left : (this.axisWidths?.left ?? 0),
      right: Math.max(this.axisWidths?.right ?? 0, widths.right),
    };
    if (
      this.axisWidths?.left === widths.left &&
      this.axisWidths?.right === widths.right
    )
      return;
    this.axisWidths = widths;
    this.axisListeners.forEach((listener) => listener(widths));
  }
  subscribeAxes(listener: (widths: AxisWidths) => void, replay = true) {
    this.axisListeners.add(listener);
    if (replay && this.axisWidths) listener(this.axisWidths);
    return () => {
      this.axisListeners.delete(listener);
    };
  }
  private listeners = new Set<(range: Window) => void>();
  publish(range: Window) {
    if (
      this.range &&
      Math.abs(this.range.from - range.from) < 0.01 &&
      Math.abs(this.range.to - range.to) < 0.01
    )
      return;
    this.range = range;
    this.listeners.forEach((listener) => listener(range));
  }
  subscribe(listener: (range: Window) => void, replay = true) {
    this.listeners.add(listener);
    if (replay && this.range) listener(this.range);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
export function connectTimeNavigation(
  chart: IChartApi,
  candles: Candle[],
  navigation: ChartNavigation,
  publishInitial = false,
) {
  if (!candles.length) return () => {};
  const first = candles[0].open_time_ms;
  const duration = candles[0].close_time_ms - first + 1;
  let applying = false;
  let ready = !publishInitial && navigation.range !== undefined;
  let initialFrame: number | undefined;
  const scale = chart.timeScale();
  // Reserve the same axis space so one UTC instant has the same horizontal coordinate.
  const publishAxes = () => {
    const left = chart.priceScale?.("left").width?.() ?? 0;
    const right = chart.priceScale?.("right").width?.() ?? 0;
    if (right > 0) navigation.publishAxes({ left, right }, publishInitial);
  };
  const unsubscribeAxes = navigation.subscribeAxes(({ left, right }) => {
    chart.applyOptions({
      leftPriceScale: { visible: left > 0, minimumWidth: left },
      rightPriceScale: { minimumWidth: right },
    });
  }, !publishInitial);
  scale.subscribeSizeChange?.(publishAxes);
  const changed = () => {
    const range = scale.getVisibleLogicalRange();
    if (ready && !applying && range)
      navigation.publish({
        // Logical indices refer to bar centers; share the viewport's outer edges.
        from: first + (range.from - 0.5) * duration,
        to: first + (range.to + 0.5) * duration,
      });
  };
  scale.subscribeVisibleLogicalRangeChange(changed);
  const unsubscribe = navigation.subscribe((range) => {
    if (publishInitial && !ready) return;
    ready = true;
    const from = (range.from - first) / duration + 0.5;
    const to = (range.to - first) / duration - 0.5;
    applying = true;
    try {
      // The main chart cannot display less than one of its own bars.
      scale.setVisibleLogicalRange(
        from <= to
          ? { from, to }
          : {
              from: (from + to) / 2,
              to: (from + to) / 2,
            },
      );
    } finally {
      applying = false;
    }
  }, !publishInitial);
  // Axis widgets and fitContent/setVisibleLogicalRange are updated on the
  // library's next frame. Reading a newly enabled axis synchronously throws.
  // The primary must also avoid replaying the preceding run's axis visibility.
  initialFrame = requestAnimationFrame(() => {
    publishAxes();
    if (publishInitial) {
      ready = true;
      changed();
    }
  });
  return () => {
    if (initialFrame !== undefined) cancelAnimationFrame(initialFrame);
    unsubscribe();
    unsubscribeAxes();
    scale.unsubscribeSizeChange?.(publishAxes);
    scale.unsubscribeVisibleLogicalRangeChange(changed);
  };
}
