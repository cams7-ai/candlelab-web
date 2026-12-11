export type ChartPaneKind = "price" | "study" | "state" | "volume" | "equity";

export const chartPaneHeights: Record<ChartPaneKind, number> = {
  price: 400,
  study: 140,
  state: 80,
  volume: 104,
  equity: 160,
};

/** Reserve room for headings and labels without enlarging compact studies. */
export function chartPaneLayout(kinds: ChartPaneKind[]) {
  const timeAxisHeight = 28;
  const separatorHeight = 1;
  const studyCount = Math.max(0, kinds.length - 1);
  const paneHeights = kinds.map((kind) => chartPaneHeights[kind]);
  const height = Math.max(
    580,
    paneHeights.reduce((sum, height) => sum + height, 0) +
      studyCount * separatorHeight +
      timeAxisHeight,
  );
  // Put the minimum-height surplus into price, keeping studies compact.
  paneHeights[0] +=
    height -
    timeAxisHeight -
    studyCount * separatorHeight -
    paneHeights.reduce((sum, height) => sum + height, 0);
  return {
    height,
    paneHeights,
    scaleMargins: paneHeights.map((height) => ({
      top: 32 / height,
      bottom: 12 / height,
    })),
  };
}
