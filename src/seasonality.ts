import { analysisSelections, isAnalysis } from "./analysis";
import type { IndicatorSelection } from "./analysis";
import type { Run } from "./types";

export const CALENDAR_ID = "SEASONALITY_CALENDAR@1";
export const calendarMonths = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];
export const calendarMetrics = [
  "mean_return_pct",
  "stddev_sample_pct",
  "sample_count",
] as const;
export function calendarSelections(run?: Run): IndicatorSelection[] {
  if (!run || !isAnalysis(run)) return [];
  return analysisSelections(run).filter((s) => s.indicator_id === CALENDAR_ID);
}

export const calendarOutput = (month: number, metric: string) =>
  `m${String(month).padStart(2, "0")}_${metric}`;
/** These persisted values are displayed in the calendar table, independently of chart zoom. */
export function calendarSeriesKeys(run?: Run) {
  return new Set(
    calendarSelections(run).flatMap((s) =>
      calendarMonths.flatMap((_, i) =>
        calendarMetrics.map(
          (metric) => `${s.key}__${calendarOutput(i + 1, metric)}`,
        ),
      ),
    ),
  );
}
