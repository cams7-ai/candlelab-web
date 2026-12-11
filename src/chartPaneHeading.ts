import type { CanvasRenderingTarget2D } from "fancy-canvas";
import type {
  IPanePrimitive,
  IPanePrimitivePaneView,
  IPrimitivePaneRenderer,
} from "lightweight-charts";

export interface PaneHeadingItem {
  label: string;
  color: string;
}

/** Draw headings on the canvas so they follow pane resizing and PDF export. */
export class ChartPaneHeading
  implements IPanePrimitive, IPanePrimitivePaneView, IPrimitivePaneRenderer
{
  constructor(private items: PaneHeadingItem[]) {}
  paneViews() {
    return [this];
  }
  renderer() {
    return this;
  }
  zOrder() {
    return "top" as const;
  }
  draw(target: CanvasRenderingTarget2D) {
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, mediaSize.width, 26);
      ctx.clip();
      ctx.font = "12px sans-serif";
      ctx.textBaseline = "middle";
      let x = 10;
      for (const item of this.items) {
        const available = mediaSize.width - x - 24;
        if (available < 24) break;
        let label = item.label;
        if (ctx.measureText(label).width > available) {
          while (label && ctx.measureText(label + "…").width > available)
            label = label.slice(0, -1);
          label += "…";
        }
        const width = ctx.measureText(label).width;
        ctx.fillStyle = "rgba(12, 26, 36, 0.94)";
        ctx.fillRect(x - 4, 3, width + 24, 22);
        ctx.fillStyle = item.color;
        ctx.fillRect(x, 10, 7, 7);
        ctx.fillStyle = "#d5e1e9";
        ctx.fillText(label, x + 13, 14);
        x += width + 32;
      }
      ctx.restore();
    });
  }
}
