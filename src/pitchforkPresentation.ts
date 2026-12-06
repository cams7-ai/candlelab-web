import { analysisSelections } from "./analysis";
import type { Indicator, Run } from "./types";

const origins = ["a_time_ms", "b_time_ms", "c_time_ms"];
const lines = ["median", "parallel_b", "parallel_c"];

export function pitchforkSelections(run?: Run) {
  return analysisSelections(run).filter(
    (s) => s.indicator_id === "PIVOT_PITCHFORK@1",
  );
}

export function canShowLatestPitchfork(run?: Run) {
  const selections = pitchforkSelections(run);
  return (
    selections.length > 0 &&
    selections.every((s) =>
      origins.every((key) => !!run?.series_metadata?.[`${s.key}__${key}`]),
    )
  );
}

/** Mask previous forks for display only. Keep the persisted points and other studies intact. */
export function latestPitchforkPoints(
  run: Run | undefined,
  points: Indicator[],
  asOfMs = Infinity,
) {
  if (!canShowLatestPitchfork(run) || !points.length) return points;
  let end = points.length - 1;
  while (end >= 0 && points[end].open_time_ms > asOfMs) end--;
  const forks = pitchforkSelections(run).map((s) => {
    const keys = origins.map((key) => `${s.key}__${key}`);
    const signature =
      end >= 0 ? keys.map((key) => points[end].values[key]) : [];
    let start = end;
    if (signature.length !== 3 || signature.some((value) => value == null))
      start = end + 1;
    else
      while (
        start > 0 &&
        keys.every((key, i) => points[start - 1].values[key] === signature[i])
      )
        start--;
    return {
      start,
      keys: [...lines, ...origins].map((key) => `${s.key}__${key}`),
    };
  });
  return points.map((point, index) => {
    const hidden = forks
      .filter((fork) => index < fork.start || index > end)
      .flatMap((fork) => fork.keys)
      .filter((key) => key in point.values);
    return hidden.length
      ? {
          ...point,
          values: {
            ...point.values,
            ...Object.fromEntries(hidden.map((key) => [key, null])),
          },
        }
      : point;
  });
}
