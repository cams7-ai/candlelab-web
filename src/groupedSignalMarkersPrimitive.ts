import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  ISeriesApi,
  ISeriesPrimitive,
  IPrimitivePaneView,
  IPrimitivePaneRenderer,
  Logical,
  PrimitiveHoveredItem,
  SeriesAttachedParameter,
} from "lightweight-charts";
import type { Candle } from "./types";
import { markerCoordinates, type TradeMarker } from "./tradeMarkersPrimitive";
import {
  layoutSignalMarkers,
  type SignalPoint,
  type PlacedSignalGroup,
} from "./signalMarkerGroups";

/** Signals use bounded margins; their density must never shrink the candle scale. */
export class GroupedSignalMarkersPrimitive
  implements ISeriesPrimitive, IPrimitivePaneView, IPrimitivePaneRenderer
{
  private attachedData: SeriesAttachedParameter | null = null;
  private markers: TradeMarker[] = [];
  private placed: PlacedSignalGroup[] = [];
  private candleIndices: Map<number, number>;
  private invalidate = () => {
    this.placed = [];
    this.attachedData?.requestUpdate();
  };

  constructor(
    private series: ISeriesApi<"Candlestick">,
    private candles: Candle[],
  ) {
    this.candleIndices = new Map(
      candles.map((candle, index) => [
        Math.floor(candle.open_time_ms / 1000),
        index,
      ]),
    );
    series.attachPrimitive(this);
  }
  attached(data: SeriesAttachedParameter) {
    this.attachedData = data;
    const scale = data.chart.timeScale();
    scale.subscribeVisibleLogicalRangeChange(this.invalidate);
    scale.subscribeSizeChange(this.invalidate);
  }
  detached() {
    const scale = this.attachedData?.chart.timeScale();
    scale?.unsubscribeVisibleLogicalRangeChange(this.invalidate);
    scale?.unsubscribeSizeChange(this.invalidate);
    this.attachedData = null;
    this.placed = [];
  }
  detach() {
    this.series.detachPrimitive(this);
  }
  setMarkers(markers: TradeMarker[]) {
    this.markers = markers.filter((marker) => !marker.execution);
    this.invalidate();
  }
  paneViews() {
    return [this];
  }
  zOrder() {
    return "top" as const;
  }
  renderer() {
    return this;
  }

  private project(from: number, to: number): SignalPoint[] {
    const scale = this.attachedData?.chart.timeScale();
    if (!scale) return [];
    const points: SignalPoint[] = [];
    for (const marker of this.markers) {
      const candleIndex = this.candleIndices.get(Number(marker.time));
      if (candleIndex === undefined) continue;
      const point = markerCoordinates(scale, marker);
      if (
        !point ||
        point.logical < Math.floor(from) ||
        point.logical > Math.ceil(to)
      )
        continue;
      points.push({
        marker,
        candleIndex,
        x: point.x,
        logical: point.logical,
        barWidth: point.barWidth,
      });
    }
    return points;
  }
  autoscaleInfo(start: Logical, end: Logical) {
    const points = this.project(start, end);
    return {
      priceRange: null,
      margins: {
        above: points.some((point) => point.marker.position === "aboveBar")
          ? 40
          : 0,
        below: points.some((point) => point.marker.position === "belowBar")
          ? 32
          : 0,
      },
    };
  }
  updateAllViews() {
    this.placed = [];
    const attached = this.attachedData;
    if (!attached) return;
    const scale = attached.chart.timeScale();
    const range = scale.getVisibleLogicalRange();
    if (!range) return;
    this.placed = layoutSignalMarkers(
      this.project(range.from, range.to),
      scale.width(),
      (group) => {
        const buy = group.position === "belowBar";
        // Include neighbouring candles under the whole badge, not only those with signals.
        const left = scale.coordinateToLogical(group.x - group.width / 2 - 6);
        const right = scale.coordinateToLogical(group.x + group.width / 2 + 6);
        const visibleFirst = Math.max(
          0,
          Math.floor(range.from - group.logicalOffset),
        );
        const visibleLast = Math.min(
          this.candles.length - 1,
          Math.ceil(range.to - group.logicalOffset),
        );
        const from = Math.max(
          visibleFirst,
          Math.min(
            group.firstCandle,
            left == null || !Number.isFinite(left)
              ? group.firstCandle
              : Math.floor(left - group.logicalOffset),
          ),
        );
        const to = Math.min(
          visibleLast,
          Math.max(
            group.lastCandle,
            right == null || !Number.isFinite(right)
              ? group.lastCandle
              : Math.ceil(right - group.logicalOffset),
          ),
        );
        let extreme = buy ? Infinity : -Infinity;
        for (let index = from; index <= to; index++) {
          const price = Number(
            buy ? this.candles[index].low : this.candles[index].high,
          );
          extreme = buy ? Math.min(extreme, price) : Math.max(extreme, price);
        }
        const anchor = attached.series.priceToCoordinate(extreme);
        if (anchor == null || !Number.isFinite(anchor)) return null;
        return anchor + (buy ? 1 : -1) * (group.height / 2 + 6);
      },
    );
  }
  getGroup(id: string) {
    return this.placed.find((item) => item.group.id === id)?.group;
  }
  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    let hovered: PrimitiveHoveredItem | null = null;
    for (const item of this.placed) {
      if (
        Math.abs(x - item.group.x) <= item.group.width / 2 + 2 &&
        Math.abs(y - item.y) <= item.height / 2 + 2
      ) {
        const distance = Math.hypot(x - item.group.x, y - item.y);
        if (hovered && (hovered.distance ?? Infinity) <= distance) continue;
        hovered = {
          externalId: item.group.id,
          zOrder: "top",
          itemType: "marker",
          hitTestPriority: 2,
          distance,
        };
      }
    }
    return hovered;
  }
  draw(target: CanvasRenderingTarget2D) {
    this.updateAllViews();
    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      context.save();
      context.beginPath();
      context.rect(0, 0, mediaSize.width, mediaSize.height);
      context.clip();
      for (const { group, y, height } of this.placed) {
        const marker = group.markers[0];
        context.save();
        context.fillStyle = marker.color;
        context.strokeStyle = marker.color;
        if (group.markers.length > 1) {
          context.lineWidth = 1;
          context.fillStyle = "#10212c";
          context.beginPath();
          context.roundRect(
            group.x - group.width / 2,
            y - height / 2,
            group.width,
            height,
            4,
          );
          context.fill();
          context.stroke();
          context.font = "600 11px sans-serif";
          context.textAlign = "center";
          context.textBaseline = "middle";
          context.fillStyle = marker.color;
          context.fillText(
            `${marker.position === "belowBar" ? "↑" : "↓"} ${group.markers.length}`,
            group.x,
            y,
          );
        } else {
          context.translate(group.x, y);
          context.scale(
            Math.min(0.5, group.width / 14),
            (height < 10 ? 0.375 : 0.5) *
              (marker.position === "belowBar" ? 1 : -1),
          );
          context.beginPath();
          context.moveTo(0, -8);
          context.lineTo(-7, 0);
          context.lineTo(-2.5, 0);
          context.lineTo(-2.5, 8);
          context.lineTo(2.5, 8);
          context.lineTo(2.5, 0);
          context.lineTo(7, 0);
          context.closePath();
          context.fill();
        }
        context.restore();
      }
      context.restore();
    });
  }
}
