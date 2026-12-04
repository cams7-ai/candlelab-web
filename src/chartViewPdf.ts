/** Export the current rendered presentation, including retrospective overlays and labels. */
export async function exportChartView(element: HTMLElement, id: string) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);
  await document.fonts?.ready;
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
  const canvas = await html2canvas(element, {
    backgroundColor: "#0c1a24",
    scale: 2,
    useCORS: true,
  });
  const width = (canvas.width * 0.264583) / 2,
    height = (canvas.height * 0.264583) / 2;
  const pdf = new jsPDF({
    orientation: width > height ? "landscape" : "portrait",
    unit: "mm",
    format: [width, height],
  });
  pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 0, width, height);
  pdf.save(`candlelab-visualizacao-${id.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`);
}
