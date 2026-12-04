import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  ISeriesPrimitive,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  SeriesAttachedParameter,
  Logical,
} from "lightweight-charts";
import { visibleDayBoxes, type UTCDayBox } from "./utcDayBoxes";
/** Background rectangles only; no extra price series, timestamps or autoscale contribution. */
export class UTCDayBoxesPrimitive
  implements ISeriesPrimitive, IPrimitivePaneView, IPrimitivePaneRenderer
{
  private attachedData: SeriesAttachedParameter | null = null;
  private visible = false;
  private views: IPrimitivePaneView[] = [this];
  constructor(private boxes: UTCDayBox[]) {}
  attached(param: SeriesAttachedParameter) {
    this.attachedData = param;
  }
  detached() {
    this.attachedData = null;
    this.visible = false;
    this.boxes = [];
  }
  setBoxes(boxes: UTCDayBox[]) {
    this.boxes = boxes;
    this.attachedData?.requestUpdate();
  }
  setVisible(visible: boolean) {
    this.visible = visible;
    this.attachedData?.requestUpdate();
  }
  paneViews() {
    return this.views;
  }
  zOrder() {
    return "bottom" as const;
  }
  renderer(): IPrimitivePaneRenderer {
    return this;
  }
  draw(target: CanvasRenderingTarget2D) {
    const attached = this.attachedData;
    if (!attached || !this.visible) return;
    const scale = attached.chart.timeScale(),
      range = scale.getVisibleLogicalRange();
    if (!range) return;
    // Installed chart version only accepts integer logical indices. Derive
    // half-bar boundaries from integer centers instead of querying fractions.
    const zero = scale.logicalToCoordinate(0 as Logical),
      one = scale.logicalToCoordinate(1 as Logical);
    if (zero === null || one === null || ![zero, one].every(Number.isFinite))
      return;
    const spacing = one - zero;
    if (spacing <= 0) return;
    const boxes = visibleDayBoxes(this.boxes, range.from, range.to);
    target.useBitmapCoordinateSpace(
      ({
        context,
        horizontalPixelRatio: rx,
        verticalPixelRatio: ry,
        bitmapSize,
      }) => {
        for (const box of boxes) {
          const first = scale.logicalToCoordinate(box.firstIndex as Logical),
            last = scale.logicalToCoordinate(box.lastIndex as Logical);
          const a = first === null ? null : first - spacing / 2,
            b = last === null ? null : last + spacing / 2;
          const h = attached.series.priceToCoordinate(Number(box.high)),
            l = attached.series.priceToCoordinate(Number(box.low));
          if (
            a === null ||
            b === null ||
            h === null ||
            l === null ||
            ![a, b, h, l].every(Number.isFinite)
          )
            continue;
          const x = Math.round(Math.min(a, b) * rx),
            y = Math.round(Math.min(h, l) * ry),
            width = Math.max(1, Math.round(Math.abs(b - a) * rx)),
            height = Math.max(1, Math.round(Math.abs(l - h) * ry));
          context.strokeStyle = box.complete ? "#a893df" : "#d9a058";
          context.lineWidth = Math.max(1, Math.round(rx));
          context.setLineDash(box.complete ? [] : [4 * rx, 3 * rx]);
          context.strokeRect(x, y, width, height);
          if (
            !box.complete &&
            (Math.min(bitmapSize.width, x + width) - Math.max(0, x)) / rx >= 70
          ) {
            context.fillStyle = "#d9a058";
            context.font = `${10 * ry}px sans-serif`;
            context.fillText(
              "Período parcial",
              Math.max(2 * rx, x + 3 * rx),
              Math.max(12 * ry, y - 3 * ry),
            );
          }
        }
      },
    );
  }
}
