import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  IPanePrimitive,
  IPanePrimitivePaneView,
  PaneAttachedParameter,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitiveHoveredItem,
  SeriesAttachedParameter,
  SeriesMarker,
  Time,
} from "lightweight-charts";
import type { Candle } from "./types";

export type TradeMarker = SeriesMarker<Time> & { execution: boolean };
interface PlacedMarker {
  marker: TradeMarker;
  x: number;
  y: number;
  radius: number;
}

/** Keep nearby candles' markers apart while retaining their exact time position. */
function placeMarker(
  placed: PlacedMarker[],
  marker: TradeMarker,
  x: number,
  anchor: number,
  radius: number,
) {
  const direction = marker.position === "belowBar" ? 1 : -1;
  let y = anchor + direction * (4 + radius);
  // Each move clears one obstacle. Bound the work and tolerate subpixel
  // rounding, which otherwise can repeatedly select the same touching marker.
  for (let attempt = 0; attempt < placed.length; attempt++) {
    const collision = placed.find(
      (item) =>
        item.marker.position === marker.position &&
        Math.hypot(x - item.x, y - item.y) < radius + item.radius + 3 - 1e-7,
    );
    if (!collision) break;
    y = collision.y + direction * (radius + collision.radius + 3);
  }
  const item = { marker, x, y, radius };
  placed.push(item);
  return item;
}

/** Direction identifies the side; an enclosing ring identifies a completed fill. */
export class TradeMarkersPrimitive
  implements ISeriesPrimitive, IPrimitivePaneView, IPrimitivePaneRenderer
{
  private attachedData: SeriesAttachedParameter | null = null;
  private markers: TradeMarker[] = [];
  private placed: PlacedMarker[] = [];
  private views: IPrimitivePaneView[] = [this];
  private candleIndices: Map<number, number>;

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
  attached(param: SeriesAttachedParameter) {
    this.attachedData = param;
  }
  detached() {
    this.attachedData = null;
    this.placed = [];
  }
  detach() {
    this.series.detachPrimitive(this);
  }
  setMarkers(markers: TradeMarker[]) {
    this.markers = markers;
    this.placed = [];
    this.attachedData?.requestUpdate();
  }
  paneViews() {
    return this.views;
  }
  zOrder() {
    return "top" as const;
  }
  renderer() {
    return this;
  }
  autoscaleInfo(start: Logical, end: Logical) {
    const placed: PlacedMarker[] = [];
    const scale = this.attachedData?.chart.timeScale();
    let above = 0,
      below = 0;
    for (const marker of this.markers) {
      const index = this.candleIndices.get(Number(marker.time));
      if (index == null || index < Math.floor(start) || index > Math.ceil(end))
        continue;
      const x = scale?.logicalToCoordinate(index as Logical);
      if (x == null || !Number.isFinite(x)) continue;
      const radius = this.markerRadius(marker, index);
      const item = placeMarker(placed, marker, x, 0, radius);
      const height = Math.abs(item.y) + radius + 3;
      if (marker.position === "belowBar") below = Math.max(below, height);
      else above = Math.max(above, height);
    }
    return { priceRange: null, margins: { above, below } };
  }
  private markerRadius(marker: TradeMarker, index: number) {
    const scale = this.attachedData?.chart.timeScale();
    const x = scale?.logicalToCoordinate(index as Logical);
    const next = scale?.logicalToCoordinate((index + 1) as Logical);
    const compact = x != null && next != null && Math.abs(next - x) < 16;
    return marker.execution ? (compact ? 6 : 8) : compact ? 4 : 5;
  }
  updateAllViews() {
    this.placed = [];
    const attached = this.attachedData;
    if (!attached) return;
    const scale = attached.chart.timeScale();
    const range = scale.getVisibleLogicalRange();
    if (!range) return;
    for (const marker of this.markers) {
      const index = this.candleIndices.get(Number(marker.time));
      if (
        index == null ||
        index < Math.floor(range.from) ||
        index > Math.ceil(range.to)
      )
        continue;
      const candle = this.candles[index];
      const buy = marker.position === "belowBar";
      const x = scale.logicalToCoordinate(index as Logical);
      const anchor = attached.series.priceToCoordinate(
        Number(buy ? candle.low : candle.high),
      );
      if (
        x == null ||
        anchor == null ||
        !Number.isFinite(x) ||
        !Number.isFinite(anchor)
      )
        continue;
      placeMarker(
        this.placed,
        marker,
        x,
        anchor,
        this.markerRadius(marker, index),
      );
    }
  }
  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    for (let i = this.placed.length - 1; i >= 0; i--) {
      const item = this.placed[i];
      const distance = Math.hypot(x - item.x, y - item.y);
      if (distance <= item.radius + 2 && item.marker.id) {
        return {
          externalId: item.marker.id,
          zOrder: "top",
          itemType: "marker",
          hitTestPriority: 2,
          distance,
        };
      }
    }
    return null;
  }
  draw(target: CanvasRenderingTarget2D) {
    this.updateAllViews();
    target.useMediaCoordinateSpace(({ context }) => {
      for (const { marker, x, y, radius } of this.placed) {
        context.save();
        context.translate(x, y);
        context.fillStyle = marker.color;
        context.strokeStyle = marker.color;
        if (marker.execution) {
          context.lineWidth = 1.8;
          context.beginPath();
          context.arc(0, 0, radius, 0, 2 * Math.PI);
          context.stroke();
        }
        // The arrow remains inside the ring, including its tip and stem.
        const direction = marker.position === "belowBar" ? 1 : -1;
        const arrowScale = radius / (marker.execution ? 12 : 8);
        context.scale(arrowScale, direction * arrowScale);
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
        context.restore();
      }
    });
  }
}

/** One guide per execution in every pane, using the shared candle time scale. */
export class ExecutionLinesPrimitive
  implements IPanePrimitive, IPanePrimitivePaneView, IPrimitivePaneRenderer
{
  private attachedData: PaneAttachedParameter | null = null;
  private markers: TradeMarker[] = [];
  private views: IPanePrimitivePaneView[] = [this];
  private candleIndices: Map<number, number>;

  constructor(candles: Candle[]) {
    this.candleIndices = new Map(
      candles.map((candle, index) => [
        Math.floor(candle.open_time_ms / 1000),
        index,
      ]),
    );
  }
  attached(param: PaneAttachedParameter) {
    this.attachedData = param;
  }
  detached() {
    this.attachedData = null;
    this.markers = [];
  }
  setMarkers(markers: TradeMarker[]) {
    this.markers = markers.filter((marker) => marker.execution);
    this.attachedData?.requestUpdate();
  }
  paneViews() {
    return this.views;
  }
  zOrder() {
    return "normal" as const;
  }
  renderer() {
    return this;
  }
  draw(target: CanvasRenderingTarget2D) {
    const scale = this.attachedData?.chart.timeScale();
    const range = scale?.getVisibleLogicalRange();
    if (!scale || !range) return;
    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      for (const marker of this.markers) {
        const index = this.candleIndices.get(Number(marker.time));
        if (
          index == null ||
          index < Math.floor(range.from) ||
          index > Math.ceil(range.to)
        )
          continue;
        const x = scale.logicalToCoordinate(index as Logical);
        if (x == null || !Number.isFinite(x)) continue;
        context.save();
        context.strokeStyle = marker.color;
        context.globalAlpha = 0.65;
        context.lineWidth = 1;
        context.lineCap = "round";
        context.setLineDash([1, 5]);
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, mediaSize.height);
        context.stroke();
        context.restore();
      }
    });
  }
}
