import type { jsPDF } from "jspdf";
import type { ReportScene } from "./reportScene";

/** Draw the same retrospective geometry as the interactive chart, clipped to its pane. */
export function drawPdfScene(
  doc: jsPDF,
  scene: ReportScene,
  px: (index: number) => number,
  py: (value: number) => number,
  frame: { left: number; top: number; width: number; height: number },
) {
  doc.saveGraphicsState();
  doc.rect(frame.left, frame.top, frame.width, frame.height, null);
  doc.clip();
  doc.discardPath();
  for (const shape of scene.shapes) {
    const x = px(shape.x1),
      y = py(shape.y1),
      x2 = px(shape.x2),
      y2 = py(shape.y2);
    if (![x, y, x2, y2].every(Number.isFinite)) continue;
    // Canvas colors may contain alpha; blend them into the report's white page.
    const alpha =
      shape.color.length === 9 ? parseInt(shape.color.slice(7), 16) / 255 : 1;
    const channels = [1, 3, 5].map((offset) =>
      Math.round(
        255 +
          (parseInt(shape.color.slice(offset, offset + 2), 16) - 255) * alpha,
      ),
    );
    doc
      .setDrawColor(channels[0], channels[1], channels[2])
      .setLineWidth(0.2)
      .setLineDashPattern(shape.dashed ? [1, 0.6] : [], 0);
    if (shape.kind === "box")
      doc.rect(
        Math.min(x, x2),
        Math.min(y, y2),
        Math.abs(x2 - x),
        Math.abs(y2 - y),
      );
    else doc.line(x, y, x2, y2);
    if (shape.label)
      doc
        .setTextColor(channels[0], channels[1], channels[2])
        .setFontSize(6)
        .text(
          shape.label,
          Math.max(frame.left + 1, x + 1),
          Math.max(frame.top + 3, Math.min(y, y2) - 1),
        );
  }
  doc.restoreGraphicsState();
}
