/** Keep studies compact, with a fixed clearance for lines and axis labels. */
export function chartPaneLayout(paneCount: number) {
  const studyHeight = 140;
  const timeAxisHeight = 28;
  const separatorHeight = 1;
  const studyCount = Math.max(0, paneCount - 1);
  const height = Math.max(
    580,
    400 + studyCount * (studyHeight + separatorHeight) + timeAxisHeight,
  );
  // Put the minimum-height surplus into price, keeping studies compact.
  const priceHeight =
    height - timeAxisHeight - studyCount * (studyHeight + separatorHeight);
  return {
    height,
    paneHeights: Array.from({ length: paneCount }, (_, index) =>
      index === 0 ? priceHeight : studyHeight,
    ),
    scaleMargins: { top: 12 / studyHeight, bottom: 12 / studyHeight },
  };
}
