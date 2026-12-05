export interface AcquisitionLimits {
  max_candles: number;
  max_per_request: number;
  interval_ms: Record<string, number>;
}

export function utcInputMillis(value: string) {
  return value ? Date.parse(value.endsWith("Z") ? value : value + "Z") : NaN;
}

/** Inclusive opening bounds on the UTC grid; only candles closed by now count. */
export function estimateAcquisitionCandles(
  start: string,
  end: string,
  duration: number | undefined,
  now = Date.now(),
) {
  const from = utcInputMillis(start),
    to = utcInputMillis(end);
  if (!duration || !Number.isFinite(from) || !Number.isFinite(to) || from > to)
    return undefined;
  const first = Math.ceil(from / duration) * duration;
  const last = Math.min(
    Math.floor(to / duration) * duration,
    Math.floor((now - duration) / duration) * duration,
  );
  return Math.max(0, Math.floor((last - first) / duration) + 1);
}
