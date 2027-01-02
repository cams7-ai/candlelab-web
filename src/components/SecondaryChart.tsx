import { markersForCandles } from "../chartMarkers";
import { ExecutionLinesPrimitive } from "../tradeMarkersPrimitive";
import { GroupedSignalMarkersPrimitive } from "../groupedSignalMarkersPrimitive";
import { secondaryIntervals } from "../candleIntervals";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  createChart,
  CandlestickSeries,
  type MouseEventParams,
} from "lightweight-charts";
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
import { utc } from "../utils";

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
  sourceSymbol,
  sourceContentHash,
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
  sourceSymbol?: string;
  sourceContentHash?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const chartHeight = 300;
  const [hoveredSignal, setHoveredSignal] = useState<{
    count: number;
    buy: boolean;
    first: number;
    last: number;
    x: number;
    y: number;
  } | null>(null);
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
        dataset.id !== datasetId ||
        dataset.interval !== interval ||
        dataset.symbol !== (sourceSymbol ?? main.symbol) ||
        (sourceContentHash !== undefined &&
          dataset.content_hash !== sourceContentHash) ||
        !sourceMs ||
        (sourceSymbol === undefined &&
          (!secondaryIntervals.some(
            (interval) => interval === dataset.interval,
          ) ||
            sourceMs >= visualIntervals[main.interval])) ||
        sourceMs > visualIntervals[main.interval] ||
        visualIntervals[main.interval] % sourceMs ||
        candles[0]?.open_time_ms !== main.first_open_time_ms ||
        candles.at(-1)?.close_time_ms !== end - 1 ||
        !validVisualSequence(candles, sourceMs)
      )
        throw new Error(
          sourceSymbol
            ? "A fonte não corresponde aos dados usados no processamento ou está incompleta. O gráfico principal continua disponível."
            : "Dados auxiliares incompatíveis ou incompletos. O principal continua disponível.",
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
      sourceSymbol,
      sourceContentHash,
    ],
  );
  const loaded =
    query.data?.dataset.id === datasetId &&
    query.data.dataset.interval === interval &&
    query.data.dataset.symbol === (sourceSymbol ?? main.symbol)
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
    setHoveredSignal(null);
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
    const markers = new GroupedSignalMarkersPrimitive(series, candles);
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
    const byId = new Map(events.map((event) => [event.id, event]));
    const onCrosshairMove = (param: MouseEventParams) => {
      const group =
        typeof param.hoveredObjectId === "string"
          ? markers.getGroup(param.hoveredObjectId)
          : undefined;
      const point = param.point;
      if (!group || !point) {
        setHoveredSignal(null);
        return;
      }
      let first = Infinity,
        last = -Infinity;
      for (const marker of group.markers) {
        const time =
          byId.get(marker.id ?? "")?.occurred_at_ms ??
          Number(marker.time) * 1000;
        first = Math.min(first, time);
        last = Math.max(last, time);
      }
      setHoveredSignal({
        count: group.markers.length,
        buy: group.markers[0].position === "belowBar",
        first,
        last,
        x: point.x,
        y: point.y,
      });
    };
    const clearHover = () => setHoveredSignal(null);
    chart.subscribeCrosshairMove(onCrosshairMove);
    chart.timeScale().subscribeVisibleLogicalRangeChange(clearHover);
    chart.timeScale().subscribeSizeChange(clearHover);
    const disconnect = connectTimeNavigation(chart, candles, navigation);
    return () => {
      disconnect();
      chart.unsubscribeCrosshairMove(onCrosshairMove);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(clearHover);
      chart.timeScale().unsubscribeSizeChange(clearHover);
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
      <div
        className="secondary-chart-plot"
        onMouseLeave={() => setHoveredSignal(null)}
      >
        <div
          ref={host}
          className="secondary-chart-canvas"
          style={{ height: chartHeight, minWidth: 0, overflow: "hidden" }}
          aria-label={
            sourceSymbol
              ? `Gráfico da fonte ${sourceSymbol} ${interval}`
              : `Gráfico secundário ${main.symbol} ${interval}`
          }
        />
        <ChartLabel
          symbol={
            sourceSymbol
              ? loaded
                ? `${loaded.dataset.base_asset}/${loaded.dataset.quote_asset}`
                : sourceSymbol
              : `${main.base_asset}/${main.quote_asset}`
          }
          interval={interval}
        />
        {hoveredSignal && (
          <div
            role="tooltip"
            className="chart-trade-tooltip secondary-signal-tooltip"
            style={{
              left: Math.max(
                8,
                Math.min(
                  hoveredSignal.x + 12,
                  (host.current?.clientWidth ?? 0) - 288,
                ),
              ),
              top:
                hoveredSignal.y > 150
                  ? hoveredSignal.y - 12
                  : hoveredSignal.y + 12,
              transform:
                hoveredSignal.y > 150 ? "translateY(-100%)" : undefined,
            }}
          >
            <strong>
              {hoveredSignal.count === 1
                ? "Sinal"
                : `${hoveredSignal.count} sinais agrupados`}{" "}
              de {hoveredSignal.buy ? "compra" : "venda"}
            </strong>
            <p>
              {utc(hoveredSignal.first)}
              {hoveredSignal.last !== hoveredSignal.first &&
                ` — ${utc(hoveredSignal.last)}`}
            </p>
            {hoveredSignal.count > 1 && (
              <p>Amplie o zoom para separar os sinais quando houver espaço.</p>
            )}
          </div>
        )}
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
