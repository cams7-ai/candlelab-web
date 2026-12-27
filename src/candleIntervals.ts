export const candleIntervals: Readonly<Record<string, number>> = {
  "1m": 60_000,
  "3m": 180_000,
  "5m": 300_000,
  "15m": 900_000,
  "30m": 1_800_000,
  "1h": 3_600_000,
};
export const secondaryIntervals = ["1m", "3m", "5m", "15m", "30m"] as const;
export type SecondaryInterval = (typeof secondaryIntervals)[number];

export function compatibleSecondaryIntervals(
  primaryMs: number,
  supported: readonly string[],
): string[] {
  return secondaryIntervals.filter(
    (interval) =>
      supported.includes(interval) &&
      candleIntervals[interval] < primaryMs &&
      primaryMs % candleIntervals[interval] === 0,
  );
}
