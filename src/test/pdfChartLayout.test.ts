import { expect, it, vi } from "vitest";
import { jsPDF } from "jspdf";
import {
  configurePdfSeries,
  drawPdfSeries,
  pdfPaneHeight,
  pdfPanelKind,
  prepareIndicatorPanels,
  PDF_STATE_COLORS,
} from "../analysisPdf";
import { chartPaneHeights } from "../chartPaneLayout";
import { dataset, runs } from "../mocks/fixtures";

const state = {
  label: "Bloqueio diário",
  unit: "state",
  pane: "daily_blocked",
  style: "line" as const,
  bounds: [0, 1] as [number, number],
};

it("preserves binary transitions and gaps rather than sampling short state changes away", () => {
  const points = Array.from({ length: 1200 }, (_, i) => ({
    open_time_ms: i * 60_000,
    values: { daily_blocked: i === 600 ? null : String(i % 2) },
  }));
  const model = prepareIndicatorPanels(
    { daily_blocked: state },
    dataset,
    points,
  );
  configurePdfSeries(model, runs[0]);
  const panel = model.panels[0];
  expect(pdfPanelKind(panel)).toBe("state");
  expect(panel.series[0].samples).toHaveLength(1199);
  expect(panel.series[0].samples[600].index).toBe(601);
  const doc = new jsPDF();
  const colors = vi.spyOn(doc, "setDrawColor");
  const line = vi.spyOn(doc, "line");
  drawPdfSeries(
    doc,
    panel.series,
    (i) => i,
    (v) => 10 - v,
    1200,
  );
  expect(colors).toHaveBeenCalledWith(PDF_STATE_COLORS.allowed);
  expect(colors).toHaveBeenCalledWith(PDF_STATE_COLORS.blocked);
  expect(line).not.toHaveBeenCalledWith(599, 9, 601, 9);
});

it("uses the same relative study sizes as the screen, including compact volume", () => {
  for (const kind of ["state", "volume", "study", "equity"] as const) {
    expect(pdfPaneHeight(kind)).toBe(chartPaneHeights[kind] * 0.4);
    expect(pdfPaneHeight(kind, true)).toBe(chartPaneHeights[kind] * 0.2);
  }
  const model = prepareIndicatorPanels({ daily_blocked: state }, dataset, [
    { open_time_ms: 0, values: { daily_blocked: "0" } },
  ]);
  expect(pdfPanelKind({ ...model.panels[0], pane: "volume_bars" })).toBe(
    "volume",
  );
  expect(pdfPaneHeight("state")).toBeLessThan(pdfPaneHeight("study"));
});
