import { expect, it, vi } from "vitest";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import { ChartPaneHeading } from "../chartPaneHeading";

it("truncates a long heading inside a narrow pane and restores the drawing context", () => {
  const context = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
    measureText: (text: string) => ({ width: text.length * 7 }),
  };
  const target = {
    useMediaCoordinateSpace: (draw: (scope: unknown) => void) =>
      draw({ context, mediaSize: { width: 160, height: 80 } }),
  } as unknown as CanvasRenderingTarget2D;
  const heading = new ChartPaneHeading([
    { label: "Bloqueio diário · 0 liberado / 1 bloqueado", color: "#13dfbe" },
    { label: "Outro indicador", color: "#fff" },
  ]);
  heading.draw(target);
  expect(context.fillText).toHaveBeenCalledTimes(1);
  const [label, x] = context.fillText.mock.calls[0] as [string, number, number];
  expect(label).toMatch(/…$/);
  expect(x + context.measureText(label).width).toBeLessThan(160);
  expect(context.clip).toHaveBeenCalled();
  expect(context.restore).toHaveBeenCalledTimes(1);
});
