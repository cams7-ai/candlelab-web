import { sceneIndex } from "./sceneIndex";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  ISeriesPrimitive,
  IPrimitivePaneView,
  IPrimitivePaneRenderer,
  SeriesAttachedParameter,
  Logical,
} from "lightweight-charts";
import type { ReportScene } from "./reportScene";
export class ReportScenePrimitive
  implements ISeriesPrimitive, IPrimitivePaneView, IPrimitivePaneRenderer
{
  private state: SeriesAttachedParameter | null = null;
  private visibleShapes: ReturnType<typeof sceneIndex>;
  constructor(scene: ReportScene) {
    this.visibleShapes = sceneIndex(scene.shapes);
  }
  attached(state: SeriesAttachedParameter) {
    this.state = state;
    state.requestUpdate();
  }
  detached() {
    this.state = null;
  }
  paneViews() {
    return [this];
  }
  zOrder() {
    return "bottom" as const;
  }
  renderer() {
    return this;
  }
  draw(target: CanvasRenderingTarget2D) {
    if (!this.state) return;
    const state = this.state,
      scale = state.chart.timeScale(),
      range = scale.getVisibleLogicalRange();
    if (!range) return;
    const zero = scale.logicalToCoordinate(0 as Logical),
      one = scale.logicalToCoordinate(1 as Logical);
    if (zero === null || one === null) return;
    const coordinate = (x: number) => zero + x * (one - zero);
    target.useBitmapCoordinateSpace(
      ({ context: ctx, horizontalPixelRatio: rx, verticalPixelRatio: ry }) => {
        for (const s of this.visibleShapes(range.from, range.to)) {
          if (
            Math.max(s.x1, s.x2) < range.from ||
            Math.min(s.x1, s.x2) > range.to
          )
            continue;
          const a = state.series.priceToCoordinate(s.y1),
            b = state.series.priceToCoordinate(s.y2);
          if (a === null || b === null) continue;
          const x = coordinate(s.x1) * rx,
            y = a * ry,
            x2 = coordinate(s.x2) * rx,
            y2 = b * ry;
          if (![x, y, x2, y2].every(Number.isFinite)) continue;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = Math.max(1, rx);
          ctx.setLineDash(s.dashed ? [5 * rx, 3 * rx] : []);
          if (s.kind === "box")
            ctx.strokeRect(
              Math.min(x, x2),
              Math.min(y, y2),
              Math.max(1, Math.abs(x2 - x)),
              Math.max(1, Math.abs(y2 - y)),
            );
          else {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x2, y2);
            ctx.stroke();
          }
          if (s.label) {
            ctx.fillStyle = s.color;
            ctx.font = `${10 * ry}px sans-serif`;
            ctx.fillText(
              s.label,
              Math.max(2 * rx, x + 3 * rx),
              Math.max(12 * ry, Math.min(y, y2) - 3 * ry),
            );
          }
        }
      },
    );
  }
}
