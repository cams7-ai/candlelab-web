import { markersForCandles } from "../chartMarkers";
import {
  ExecutionLinesPrimitive,
  TradeMarkersPrimitive,
} from "../tradeMarkersPrimitive";
import { secondaryIntervals } from "../candleIntervals";
import { useLayoutEffect, useMemo, useRef } from "react";
import { createChart, CandlestickSeries } from "lightweight-charts";
import { allPages, request, resource } from "../api";
import { useQuery } from "../hooks";
import type { Candle, Dataset, TradeEvent, TimeWindowRange } from "../types";
import { candleData } from "../chartData";
import { validVisualSequence, visualIntervals } from "../visualCandles";
import {
  ChartNavigation,
  connectTimeNavigation,
  synchronizedTimeScaleOptions,
} from "../chartNavigation";
import { ErrorNotice, Loading } from "./common";
import { ChartLabel } from "./ChartLabel";

export default function SecondaryChart({
  datasetId,
  main,
  events,
  navigation,
  window,
  showSignals,
  showFills = false,
  feeRate,
  preciseExecutions = false,
  interval,
}: {
  datasetId: string;
  main: Dataset;
  events: TradeEvent[];
  navigation: ChartNavigation;
  window?: TimeWindowRange;
  showSignals: boolean;
  showFills?: boolean;
  feeRate?: string;
  preciseExecutions?: boolean;
  interval: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chartHeight = 300;
  const query = useQuery(
    async (signal) => {
      const end = main.last_open_time_ms + visualIntervals[main.interval];
      const [dataset, rows] = await Promise.all([
        request<Dataset>(`/datasets/${resource(datasetId)}`, { signal }),
        allPages<Candle>(
          `/datasets/${resource(datasetId)}/candles?limit=1000&from_ms=${main.first_open_time_ms}&to_ms=${end}`,
          signal,
          (c) => String(c.open_time_ms),
        ),
      ]);
      const candles = rows.filter(
        (c) =>
          c.open_time_ms >= main.first_open_time_ms && c.open_time_ms < end,
      );
      const sourceMs = visualIntervals[dataset.interval];
      if (
        dataset.interval !== interval ||
        dataset.symbol !== main.symbol ||
        !secondaryIntervals.some((interval) => interval === dataset.interval) ||
        sourceMs >= visualIntervals[main.interval] ||
        visualIntervals[main.interval] % sourceMs ||
        candles[0]?.open_time_ms !== main.first_open_time_ms ||
        candles.at(-1)?.close_time_ms !== end - 1 ||
        !validVisualSequence(candles, sourceMs)
      )
        throw new Error(
          "Dados auxiliares incompatíveis ou incompletos. O principal continua disponível.",
        );
      return { dataset, candles };
    },
    [
      datasetId,
      main.id,
      main.interval,
      main.first_open_time_ms,
      main.last_open_time_ms,
      interval,
    ],
  );
  const loaded =
    query.data?.dataset.id === datasetId &&
    query.data.dataset.interval === interval
      ? query.data
      : undefined;
  const candles = useMemo(
    () =>
      (loaded?.candles ?? []).filter(
        (c) =>
          !window ||
          (c.open_time_ms + visualIntervals[interval] > window.start_time_ms &&
            c.open_time_ms <=
              window.end_time_ms + visualIntervals[main.interval] - 1),
      ),
    [loaded, interval, window, main.interval],
  );
  useLayoutEffect(() => {
    if (!host.current || !interval || !candles.length) return;
    const chart = createChart(host.current, {
      autoSize: true,
      height: chartHeight,
      layout: { background: { color: "#0c1a24" }, textColor: "#bbcad5" },
      grid: {
        vertLines: { color: "#172b36" },
        horzLines: { color: "#1b303b" },
      },
      rightPriceScale: { scaleMargins: { top: 0.08, bottom: 0.08 } },
      timeScale: { ...synchronizedTimeScaleOptions, timeVisible: true },
      localization: { locale: "pt-BR" },
    });
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#13dfbe",
      downColor: "#ff626e",
      borderVisible: false,
    });
    series.setData(candleData(candles));
    const markers = new TradeMarkersPrimitive(series, candles);
    markers.setMarkers(
      markersForCandles(events, candles, showSignals, false, feeRate, {
        signalOccurrence: true,
      }),
    );
    const pane = chart.panes()[0];
    const executionLines = new ExecutionLinesPrimitive();
    pane.attachPrimitive(executionLines);
    executionLines.setMarkers(
      markersForCandles(events, candles, false, showFills, feeRate, {
        executionOccurrence: preciseExecutions,
      }),
    );
    chart.timeScale().fitContent();
    const disconnect = connectTimeNavigation(chart, candles, navigation);
    return () => {
      disconnect();
      markers.detach();
      pane.detachPrimitive(executionLines);
      chart.remove();
    };
  }, [
    candles,
    interval,
    events,
    navigation,
    showSignals,
    showFills,
    feeRate,
    preciseExecutions,
  ]);
  return (
    <div className="secondary-chart">
      <div className="secondary-chart-plot">
        <div
          ref={host}
          className="secondary-chart-canvas"
          style={{ height: chartHeight, minWidth: 0, overflow: "hidden" }}
          aria-label={`Gráfico secundário ${main.symbol} ${interval}`}
        />
        <ChartLabel
          symbol={`${main.base_asset}/${main.quote_asset}`}
          interval={interval}
        />
        {query.loading && (
          <div className="secondary-chart-loading">
            <Loading />
          </div>
        )}
      </div>
      {query.error && <ErrorNotice error={query.error} retry={query.retry} />}
      {!query.loading && !query.error && !candles.length && (
        <p role="status" className="secondary-chart-status">
          Nenhum candle auxiliar nesta janela.
        </p>
      )}
    </div>
  );
}
