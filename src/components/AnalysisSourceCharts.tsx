import { lazy, Suspense, useMemo } from "react";
import { analysisChartSources } from "../analysisSources";
import type { ChartNavigation } from "../chartNavigation";
import type { Dataset, Run, TimeWindowRange, TradeEvent } from "../types";
import { Loading } from "./common";

const SecondaryChart = lazy(() => import("./SecondaryChart"));
const noEvents: TradeEvent[] = [];

export function AnalysisSourceCharts({
  run,
  main,
  ...context
}: {
  run?: Run;
  main: Dataset;
  navigation: ChartNavigation;
  window?: TimeWindowRange;
}) {
  const sources = useMemo(
    () =>
      analysisChartSources(run).filter(
        (source) =>
          !(
            source.id === main.id &&
            source.symbol === main.symbol &&
            source.interval === main.interval &&
            (source.content_hash === undefined ||
              source.content_hash === main.content_hash)
          ),
      ),
    [run, main],
  );
  return (
    <>
      {sources.map((source) => (
        <section
          key={JSON.stringify([
            source.id,
            source.symbol,
            source.interval,
            source.content_hash,
          ])}
          className="panel secondary-chart-panel"
          aria-label={`Fonte de ${source.symbol}`}
        >
          <Suspense fallback={<Loading />}>
            <SecondaryChart
              {...context}
              main={main}
              datasetId={source.id}
              interval={source.interval}
              sourceSymbol={source.symbol}
              sourceContentHash={source.content_hash}
              events={noEvents}
              showSignals={false}
              showFills={false}
            />
          </Suspense>
        </section>
      ))}
    </>
  );
}
