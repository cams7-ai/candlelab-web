import {
  canShowLatestPitchfork,
  latestPitchforkPoints,
  pitchforkSelections,
} from "../pitchforkPresentation";
import {
  candleData,
  indicatorData,
  equityData,
  histogramData,
  histogramColors,
} from "../chartData";
import { useSessionViewState } from "../useSessionViewState";
import { readChartRange, saveChartRange } from "../chartViewState";
import { SavedTimeWindows } from "./SavedTimeWindows";
import type { TimeWindowRange } from "../types";
import { RatingsTimeframesTable } from "./RatingsTimeframesTable";
import { volumeCandleGroups } from "../volumeCandles";
import { reportScene } from "../reportScene";
import { ReportScenePrimitive } from "../reportScenePrimitive";
import { periodBoxes, periodLabels, type BoxPeriod } from "../periodBoxes";
import { UTCDayBoxesSummary } from "./UTCDayBoxesSummary";
import { type UTCDayBox } from "../utcDayBoxes";
import { UTCDayBoxesPrimitive } from "../utcDayBoxesPrimitive";
import { BollingerBars } from "../bollingerBars";
import {
  ExecutionLinesPrimitive,
  TradeMarkersPrimitive,
  type TradeMarker,
} from "../tradeMarkersPrimitive";
import { calendarSeriesKeys } from "../seasonality";
import { analysisSelections, isAnalysis } from "../analysis";
import { chartSeriesLayout } from "../chartSeriesLayout";
import { chartPaneLayout, type ChartPaneKind } from "../chartPaneLayout";
import { ChartPaneHeading, type PaneHeadingItem } from "../chartPaneHeading";
import { Icon } from "./Icon";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { visibleAverageIndex, type VisibleAverage } from "../visibleAverage";
import { format, utc } from "../utils";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  type IChartApi,
  type ISeriesApi,
  type SeriesDefinition,
  type SeriesType,
  type SeriesPartialOptionsMap,
  type IPriceLine,
  type MouseEventParams,
  type UTCTimestamp,
  type Time,
  type LogicalRange,
} from "lightweight-charts";
import type { Candle, Equity, Indicator, Run, TradeEvent } from "../types";
import { indicatorContext } from "../combinations";
import { saleOutcomes, tradeColors } from "../tradeOutcomes";
export const chartTime = (ms: number) => Math.floor(ms / 1000) as UTCTimestamp;
export function markersFor(
  events: TradeEvent[],
  signals: boolean,
  fills: boolean,
  feeRate?: string,
): TradeMarker[] {
  const outcomes = saleOutcomes(events, feeRate);
  return events
    .filter((e) => e.asset !== "ETH")
    .filter(
      (e) =>
        !(
          e.kind === "signal" &&
          (e.order_type === "PROTECTIVE_STOP@1" ||
            e.order_type === "TAKE_PROFIT@1" ||
            e.order_type === "PROTECTIVE_STOP" ||
            e.order_type === "TAKE_PROFIT")
        ),
    )
    .filter((e) =>
      e.kind === "signal" ? signals : e.kind === "fill" ? fills : false,
    )
    .sort((a, b) => a.open_time_ms - b.open_time_ms || a.seq - b.seq)
    .map((e) => ({
      time: chartTime(e.open_time_ms),
      position: e.side === "BUY" ? "belowBar" : "aboveBar",
      color:
        e.kind === "signal"
          ? tradeColors.unknown
          : e.side === "BUY"
            ? tradeColors.buy
            : tradeColors[outcomes.get(e.id) ?? "unknown"],
      shape: e.side === "BUY" ? "arrowUp" : "arrowDown",
      size: e.kind === "fill" ? 1 : 0.7,
      text: "",
      execution: e.kind === "fill",
      id: e.id,
    }));
}
const palette = ["#f5c344", "#19d9e2", "#cb77f3", "#77c783", "#ed9567"];
export function Chart({
  candles: sourceCandles,
  indicators: sourceIndicators,
  events,
  equity: sourceEquity,
  run,
  feeRate,
  signals,
  fills,
  onSignalsChange,
  onFillsChange,
  onTimeWindowChange,
  onLatestPitchforkOnlyChange,
  onRetrospectiveOverlaysChange,
  onVolumeEnabledChange,
  sessionId,
}: {
  sessionId?: string;
  candles: Candle[];
  indicators: Indicator[];
  events: TradeEvent[];
  equity: Equity[];
  run?: Run;
  feeRate?: string;
  signals: boolean;
  fills: boolean;
  onSignalsChange?: (enabled: boolean) => void;
  onFillsChange?: (enabled: boolean) => void;
  onTimeWindowChange?: (range: TimeWindowRange | undefined) => void;
  onLatestPitchforkOnlyChange?: (enabled: boolean) => void;
  onRetrospectiveOverlaysChange?: (enabled: boolean) => void;
  onVolumeEnabledChange?: (enabled: boolean) => void;
}) {
  const [windowOpen, setWindowOpen] = useSessionViewState(
    sessionId,
    "windowOpen",
    false,
  );
  const [windowInfoVisible, setWindowInfoVisible] = useSessionViewState(
    sessionId,
    "windowInfoVisible",
    true,
  );
  const [windowStart, setWindowStart] = useSessionViewState(
    sessionId,
    "windowStart",
    "",
  );
  const [windowEnd, setWindowEnd] = useSessionViewState(
    sessionId,
    "windowEnd",
    "",
  );
  const [windowError, setWindowError] = useState<string>();
  const [timeWindow, setTimeWindow] = useSessionViewState<
    | {
        start: number;
        end: number;
      }
    | undefined
  >(sessionId, "timeWindow", undefined);
  useEffect(() => {
    onTimeWindowChange?.(
      timeWindow
        ? {
            start_time_ms: timeWindow.start,
            end_time_ms: timeWindow.end,
          }
        : undefined,
    );
  }, [timeWindow, onTimeWindowChange]);
  const [latestPitchforkOnly, setLatestPitchforkOnly] = useSessionViewState(
    sessionId,
    "latestPitchforkOnly",
    false,
  );
  const showLatestPitchfork =
    latestPitchforkOnly && canShowLatestPitchfork(run);
  useEffect(() => {
    onLatestPitchforkOnlyChange?.(showLatestPitchfork);
  }, [showLatestPitchfork, onLatestPitchforkOnlyChange]);
  const originalRange = useRef<LogicalRange | null>(null);
  const originalRangeLoaded = useRef(false);
  if (!originalRangeLoaded.current) {
    originalRange.current = readChartRange(
      sessionId,
      "originalRange",
      sourceCandles,
    );
    originalRangeLoaded.current = true;
  }
  const restoreRange = useRef(false);
  const windowId = useId();
  const candles = useMemo(
    () =>
      timeWindow
        ? sourceCandles.filter(
            (c) =>
              c.open_time_ms >= timeWindow.start &&
              c.open_time_ms <= timeWindow.end,
          )
        : sourceCandles,
    [sourceCandles, timeWindow],
  );
  const indicators = useMemo(() => {
    const points = showLatestPitchfork
      ? latestPitchforkPoints(run, sourceIndicators, timeWindow?.end)
      : sourceIndicators;
    return timeWindow
      ? points.filter(
          (p) =>
            p.open_time_ms >= timeWindow.start &&
            p.open_time_ms <= timeWindow.end,
        )
      : points;
  }, [sourceIndicators, timeWindow, showLatestPitchfork, run]);
  const equity = useMemo(
    () =>
      timeWindow
        ? sourceEquity.filter(
            (p) =>
              p.open_time_ms >= timeWindow.start &&
              p.open_time_ms <= timeWindow.end,
          )
        : sourceEquity,
    [sourceEquity, timeWindow],
  );
  function closeWindow() {
    restoreRange.current = Boolean(timeWindow);
    setTimeWindow(undefined);
    setWindowOpen(false);
    setWindowError(undefined);
  }
  function validateRange(range: TimeWindowRange) {
    const { start_time_ms: start, end_time_ms: end } = range;
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) {
      setWindowError(
        "Informe um início válido e um fim igual ou posterior ao início.",
      );
      return false;
    }
    if (
      !sourceCandles.some(
        (c) => c.open_time_ms >= start && c.open_time_ms <= end,
      )
    ) {
      setWindowError("Nenhum candle disponível no intervalo informado.");
      return false;
    }
    setWindowError(undefined);
    return true;
  }
  function draftRange(): TimeWindowRange | undefined {
    const range = {
      start_time_ms: Date.parse(windowStart + "Z"),
      end_time_ms: Date.parse(windowEnd + "Z"),
    };
    return validateRange(range) ? range : undefined;
  }
  function applyRange(range: TimeWindowRange) {
    if (!validateRange(range)) return;
    if (!timeWindow) {
      originalRange.current =
        chartRef.current?.timeScale().getVisibleLogicalRange() ?? null;
      saveChartRange(
        sessionId,
        "originalRange",
        sourceCandles,
        originalRange.current,
      );
    }
    setTimeWindow({ start: range.start_time_ms, end: range.end_time_ms });
  }
  const hasCandleVolume = useMemo(
    () =>
      candles.some(
        (c) =>
          c.base_volume != null &&
          Number.isFinite(Number(c.base_volume)) &&
          Number(c.base_volume) >= 0,
      ),
    [candles],
  );
  const seriesKeys = useMemo(
    () =>
      Array.from(
        new Set(indicators.flatMap((point) => Object.keys(point.values))),
      ),
    [indicators],
  );
  const seriesLayouts = useMemo(
    () =>
      new Map(
        seriesKeys.map((key) => [
          key,
          chartSeriesLayout(key, run, candles, hasCandleVolume),
        ]),
      ),
    [seriesKeys, run, candles, hasCandleVolume],
  );
  const [ratingVotes, setRatingVotes] = useSessionViewState<
    Record<string, string>
  >(sessionId, "ratingVotes", {});
  const ratingVoteGroups = useMemo(() => {
    const groups = new Map<string, { key: string; label: string }[]>();
    for (const key of seriesKeys) {
      const { ratingVote, presentation } = seriesLayouts.get(key)!;
      if (!ratingVote) continue;
      if (!groups.has(ratingVote)) groups.set(ratingVote, []);
      groups.get(ratingVote)!.push({ key, label: presentation.label });
    }
    return [...groups];
  }, [seriesKeys, seriesLayouts]);
  const volumeLegend = useMemo(
    () =>
      seriesKeys.flatMap((key, index) => {
        const { presentation, sharedVolume, quoteVolume, hidden } =
          seriesLayouts.get(key)!;
        if (
          !sharedVolume ||
          hidden ||
          !indicators.some(
            (point) =>
              point.values[key] != null &&
              Number.isFinite(Number(point.values[key])),
          )
        )
          return [];
        const { prefix } = indicatorContext(run, key);
        return [
          {
            key,
            label: prefix + presentation.label,
            quoteVolume,
            color: palette[index % palette.length],
          },
        ];
      }),
    [seriesKeys, seriesLayouts, indicators, run],
  );
  const volumeData = useMemo(
    () =>
      candles.map((c) => {
        const value = Number(c.base_volume);
        const time = chartTime(c.open_time_ms);
        return c.base_volume == null || !Number.isFinite(value) || value < 0
          ? { time }
          : {
              time,
              value,
              color:
                Number(c.close) >= Number(c.open) ? "#13dfbe80" : "#ff626e80",
            };
      }),
    [candles],
  );
  const preparedVolumeGroups = useMemo(
    () => volumeCandleGroups(indicators, run?.series_metadata),
    [indicators, run?.series_metadata],
  );
  const hasQuoteVolume = volumeLegend.some((item) => item.quoteVolume);
  const optionsId = useId();
  const optionsButton = useRef<HTMLButtonElement>(null);
  const [optionsOpen, setOptionsOpen] = useSessionViewState(
    sessionId,
    "optionsOpen",
    false,
  );
  const [technicalEnabled, setTechnicalEnabled] = useSessionViewState(
    sessionId,
    "technicalEnabled",
    true,
  );
  const [operationsEnabled, setOperationsEnabled] = useSessionViewState(
    sessionId,
    "operationsEnabled",
    true,
  );
  const [volumeEnabled, setVolumeEnabled] = useSessionViewState(
    sessionId,
    "volumeEnabled",
    false,
  );
  useEffect(() => {
    onVolumeEnabledChange?.(volumeEnabled);
  }, [volumeEnabled, onVolumeEnabledChange]);
  const [equityEnabled, setEquityEnabled] = useSessionViewState(
    sessionId,
    "equityEnabled",
    true,
  );
  const viewport = useRef<{
    candles: Candle[];
    range: LogicalRange | null;
  } | null>(null);
  if (!viewport.current)
    viewport.current = {
      candles,
      range: readChartRange(sessionId, "viewport", candles),
    };
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const priceRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const loadedCandles = useRef<Candle[]>();
  const markersRef = useRef<TradeMarkersPrimitive | null>(null);
  const executionLinesRef = useRef<ExecutionLinesPrimitive[]>([]);
  const [hoveredTrade, setHoveredTrade] = useState<{
    event: TradeEvent;
    x: number;
    y: number;
  } | null>(null);
  const [averageEnabled, setAverageEnabled] = useSessionViewState(
    sessionId,
    "averageEnabled",
    false,
  );
  const [average, setAverage] = useState<VisibleAverage | null>(null);
  const averageEnabledRef = useRef(averageEnabled);
  const updateAverageRef = useRef<(() => void) | null>(null);
  const [wideBars, setWideBars] = useSessionViewState(
    sessionId,
    "wideBars",
    false,
  );
  const wideBarsRef = useRef(wideBars);
  const updateBarStyleRef = useRef<(() => void) | null>(null);
  const [viewPdfBusy, setViewPdfBusy] = useState(false);
  const [viewPdfError, setViewPdfError] = useState<string>();
  const [sceneEnabled, setSceneEnabled] = useSessionViewState(
    sessionId,
    "sceneEnabled",
    false,
  );
  useEffect(() => {
    onRetrospectiveOverlaysChange?.(sceneEnabled && technicalEnabled);
  }, [sceneEnabled, technicalEnabled, onRetrospectiveOverlaysChange]);
  const sceneEnabledRef = useRef(sceneEnabled);
  const updateSceneRef = useRef<(() => void) | null>(null);
  const [sceneNotes, setSceneNotes] = useState<string[]>([]);
  const [activeGaps, setActiveGaps] = useState<
    ReturnType<typeof reportScene>["gaps"]
  >([]);
  const [gapLimit, setGapLimit] = useSessionViewState(
    sessionId,
    "gapLimit",
    100,
  );
  const [boxPeriod, setBoxPeriod] = useSessionViewState<BoxPeriod>(
    sessionId,
    "boxPeriod",
    "day",
  );
  const [boxHeikin, setBoxHeikin] = useSessionViewState(
    sessionId,
    "boxHeikin",
    false,
  );
  const boxPeriodRef = useRef<BoxPeriod>(boxPeriod),
    boxHeikinRef = useRef(boxHeikin);
  const [dayBoxesEnabled, setDayBoxesEnabled] = useSessionViewState(
    sessionId,
    "dayBoxesEnabled",
    false,
  );
  const [dayBoxes, setDayBoxes] = useState<UTCDayBox[]>([]);
  const dayBoxesEnabledRef = useRef(dayBoxesEnabled);
  const updateDayBoxesRef = useRef<(() => void) | null>(null);
  function toggleDayBoxes(enabled: boolean) {
    dayBoxesEnabledRef.current = enabled;
    setDayBoxesEnabled(enabled);
    updateDayBoxesRef.current?.();
  }
  function toggleWideBars(enabled: boolean) {
    wideBarsRef.current = enabled;
    setWideBars(enabled);
    updateBarStyleRef.current?.();
  }
  function toggleAverage(enabled: boolean) {
    averageEnabledRef.current = enabled;
    setAverageEnabled(enabled);
    updateAverageRef.current?.();
  }
  function zoom(factor: number) {
    const timeScale = chartRef.current?.timeScale();
    const range = timeScale?.getVisibleLogicalRange();
    if (!timeScale || !range) return;
    const center = (range.from + range.to) / 2;
    const halfRange = Math.max(1, ((range.to - range.from) * factor) / 2);
    timeScale.setVisibleLogicalRange({
      from: center - halfRange,
      to: center + halfRange,
    });
  }
  useLayoutEffect(() => {
    if (!host.current) return;
    if (!chartRef.current) {
      const chart = createChart(host.current, {
        autoSize: true,
        height: 580,
        layout: {
          background: { type: ColorType.Solid, color: "#0c1a24" },
          textColor: "#bbcad5",
          panes: {
            separatorColor: "#36505e",
            separatorHoverColor: "#557888",
            enableResize: true,
          },
        },
        grid: {
          vertLines: { color: "#172b36" },
          horzLines: { color: "#1b303b" },
        },
        rightPriceScale: {
          borderColor: "#36505e",
          scaleMargins: { top: 0.08, bottom: 0.08 },
        },
        // Chart-wide axis width is determined from the first pane.
        leftPriceScale: {
          visible: technicalEnabled && hasQuoteVolume,
          minimumWidth: 72,
          borderColor: "#36505e",
        },
        timeScale: {
          borderColor: "#36505e",
          timeVisible: true,
          secondsVisible: false,
        },
        localization: { locale: "pt-BR" },
        crosshair: { mode: 0 },
      });
      chartRef.current = chart;
      const price = chart.addSeries(CandlestickSeries, {
        upColor: "#13dfbe",
        downColor: "#ff626e",
        borderVisible: false,
        wickUpColor: "#13dfbe",
        wickDownColor: "#ff626e",
      });
      priceRef.current = price;
    }
    const chart = chartRef.current!;
    const price = priceRef.current!;
    chart.applyOptions({
      leftPriceScale: {
        visible: technicalEnabled && hasQuoteVolume,
        minimumWidth: 72,
      },
      rightPriceScale: { scaleMargins: { top: 0.08, bottom: 0.08 } },
    });
    const removeSeries: (() => void)[] = [];
    const addSeries = <T extends SeriesType>(
      definition: SeriesDefinition<T>,
      options?: SeriesPartialOptionsMap[T],
      paneIndex?: number,
    ) => {
      const series = chart.addSeries(definition, options, paneIndex);
      removeSeries.push(() => chart.removeSeries(series));
      return series;
    };
    const priceData = candleData(candles);
    if (loadedCandles.current !== candles) {
      price.setData(priceData);
      loadedCandles.current = candles;
    }
    let customBars: ReturnType<typeof chart.addCustomSeries> | undefined;
    let styleActive = true;
    const updateBarStyle = () => {
      if (!styleActive) return;
      if (wideBarsRef.current) {
        if (!customBars) {
          customBars = chart.addCustomSeries(
            new BollingerBars(),
            { priceLineVisible: false, lastValueVisible: false },
            0,
          );
          const customSeries = customBars;
          removeSeries.push(() => chart.removeSeries(customSeries));
          customBars.setData(priceData);
          // Keep the original price source first and indicator lines above the bars.
          customBars.setSeriesOrder(1);
        }
        customBars.applyOptions({ visible: true });
        const last = priceData.at(-1);
        price.applyOptions({
          upColor: "#00000000",
          downColor: "#00000000",
          wickVisible: false,
          priceLineColor: last
            ? last.close >= last.open
              ? "#13dfbe"
              : "#ff626e"
            : "",
        });
      } else {
        customBars?.applyOptions({ visible: false });
        price.applyOptions({
          upColor: "#13dfbe",
          downColor: "#ff626e",
          wickVisible: true,
          priceLineColor: "",
        });
      }
    };
    updateBarStyleRef.current = updateBarStyle;
    updateBarStyle();
    let dailyPrimitive: UTCDayBoxesPrimitive | undefined;
    let dailyActive = true;
    let boxConfiguration = "";
    const updateDayBoxes = () => {
      if (!dailyActive) return;
      const configuration = boxPeriodRef.current + String(boxHeikinRef.current);
      if (
        dayBoxesEnabledRef.current &&
        (!dailyPrimitive || configuration !== boxConfiguration)
      ) {
        const boxes = periodBoxes(
          candles,
          boxPeriodRef.current,
          boxHeikinRef.current,
        );
        setDayBoxes(boxes);
        boxConfiguration = configuration;
        if (!dailyPrimitive) {
          dailyPrimitive = new UTCDayBoxesPrimitive(boxes);
          price.attachPrimitive(dailyPrimitive);
        } else dailyPrimitive.setBoxes(boxes);
      }
      dailyPrimitive?.setVisible(dayBoxesEnabledRef.current);
    };
    updateDayBoxesRef.current = updateDayBoxes;
    updateDayBoxes();
    let scenePrimitive: ReportScenePrimitive | undefined;
    let hiddenSceneKeys = new Set<string>();
    const sourceSeries = new Map<
      string,
      { applyOptions: (options: { visible: boolean }) => void }
    >();
    const updateScene = () => {
      if (scenePrimitive) {
        price.detachPrimitive(scenePrimitive);
        scenePrimitive = undefined;
      }
      hiddenSceneKeys = new Set<string>();
      if (sceneEnabledRef.current && technicalEnabled) {
        const scene = reportScene(candles, indicators, run, {
          latestPitchforkOnly: showLatestPitchfork,
        });
        setSceneNotes(scene.notes);
        setActiveGaps(scene.gaps);
        setGapLimit(100);
        hiddenSceneKeys = new Set(scene.hiddenKeys);
        if (scene.shapes.length) {
          scenePrimitive = new ReportScenePrimitive(scene);
          price.attachPrimitive(scenePrimitive);
        }
      }
      for (const [key, series] of sourceSeries)
        series.applyOptions({ visible: !hiddenSceneKeys.has(key) });
    };
    updateSceneRef.current = updateScene;
    updateScene();
    const markers = new TradeMarkersPrimitive(price, candles);
    markersRef.current = markers;
    const keys = seriesKeys;
    const tableKeys = calendarSeriesKeys(run);
    const volumeGroups = preparedVolumeGroups;
    const renderedVolume = new Set<string>();
    let pane = 1;
    let volumePane: number | undefined;
    const getVolumePane = () => (volumePane ??= pane++);
    const hasPaneData = (key: string) =>
      indicators.some(
        (point) =>
          point.values[key] != null &&
          Number.isFinite(Number(point.values[key])),
      );
    // Keep volume next to price, even if another study is listed first.
    if (
      (volumeEnabled && volumeData.some((point) => "value" in point)) ||
      (technicalEnabled &&
        keys.some((key) => {
          const layout = seriesLayouts.get(key)!;
          return layout.sharedVolume && !layout.hidden && hasPaneData(key);
        }))
    )
      getVolumePane();
    const paneKinds = new Map<number, ChartPaneKind>([[0, "price"]]);
    const paneHeadings = new Map<number, PaneHeadingItem[]>([
      [0, [{ label: "Preço · Candles", color: "#bbcad5" }]],
    ]);
    const describePane = (
      index: number,
      kind: ChartPaneKind,
      label: string,
      color: string,
    ) => {
      const previous = paneKinds.get(index);
      // Mixed outputs need the space of a regular study, not a state strip.
      paneKinds.set(index, previous && previous !== kind ? "study" : kind);
      const items = paneHeadings.get(index) ?? [];
      if (!items.some((item) => item.label === label))
        items.push({ label, color });
      paneHeadings.set(index, items);
    };
    const groups = new Map<string, number>();
    const thresholds = new Set<string>();
    keys.forEach((key, index) => {
      if (!technicalEnabled) return;
      if (tableKeys.has(key)) return;
      // Whitespace-only series create blank panes; zero is a valid observation.
      if (!hasPaneData(key)) return;
      const { prefix, indicatorKey, parameters } = indicatorContext(run, key);
      const {
        presentation,
        sharedVolume: sharesVolumePane,
        quoteVolume: isQuoteVolume,
        hidden,
        separatePane,
        referenceLevel,
        ratingVote,
      } = seriesLayouts.get(key)!;
      if (hidden) return;
      if (ratingVote && ratingVotes[ratingVote] !== key) return;
      const isVolume = presentation.unit === "volume" || isQuoteVolume;
      const isBinaryState =
        presentation.unit === "state" &&
        presentation.bounds?.[0] === 0 &&
        presentation.bounds?.[1] === 1;
      const priceScaleId = isQuoteVolume ? "left" : "right";
      let paneIndex = 0;
      if (sharesVolumePane) {
        paneIndex = getVolumePane();
      } else if (separatePane || presentation.pane !== "price") {
        const group = separatePane ?? prefix + presentation.pane;
        if (!groups.has(group)) groups.set(group, pane++);
        paneIndex = groups.get(group)!;
      }
      if (paneIndex > 0)
        describePane(
          paneIndex,
          sharesVolumePane ? "volume" : isBinaryState ? "state" : "study",
          prefix +
            presentation.label +
            (indicatorKey === "daily_blocked"
              ? " · 0 liberado / 1 bloqueado"
              : ""),
          palette[index % palette.length],
        );
      const volumeGroup = volumeGroups.find((group) =>
        group.keys.includes(key),
      );
      if (volumeGroup) {
        if (!renderedVolume.has(volumeGroup.prefix)) {
          addSeries(
            CandlestickSeries,
            {
              upColor: "#13dfbe",
              downColor: "#ff626e",
              borderVisible: false,
              wickUpColor: "#13dfbe",
              wickDownColor: "#ff626e",
              priceLineVisible: false,
              lastValueVisible: !sharesVolumePane,
              title: sharesVolumePane ? "" : volumeGroup.prefix,
              priceFormat: { type: "volume" },
              priceScaleId,
            },
            paneIndex,
          ).setData(
            volumeGroup.candles.map((c) =>
              c.open === undefined
                ? { time: chartTime(c.open_time_ms) }
                : {
                    time: chartTime(c.open_time_ms),
                    open: c.open,
                    high: c.high!,
                    low: c.low!,
                    close: c.close!,
                  },
            ),
          );
          renderedVolume.add(volumeGroup.prefix);
        }
        return;
      }
      const options = {
        color: palette[index % palette.length],
        lineWidth: 2 as const,
        title: sharesVolumePane ? "" : prefix + presentation.label,
        priceLineVisible: false,
        lastValueVisible: !sharesVolumePane,
        ...(isBinaryState
          ? {
              lineType: LineType.WithSteps,
              priceFormat: { type: "price" as const, precision: 0, minMove: 1 },
            }
          : {}),
        ...(["daily_peak", "daily_blocked"].includes(indicatorKey)
          ? { lineType: LineType.WithSteps }
          : {}),
        ...(isVolume
          ? { priceScaleId, priceFormat: { type: "volume" as const } }
          : {}),
        ...(presentation.bounds
          ? {
              autoscaleInfoProvider: () => ({
                priceRange: {
                  minValue: presentation.bounds![0],
                  maxValue: presentation.bounds![1],
                },
              }),
            }
          : {}),
      };
      let referenceSeries: ReturnType<typeof chart.addSeries>;
      if (presentation.style === "histogram") {
        const positiveColor = sharesVolumePane
          ? palette[index % palette.length]
          : histogramColors.positive;
        referenceSeries = addSeries(
          HistogramSeries,
          {
            ...options,
            color: positiveColor,
            ...(presentation.unit === "volume"
              ? { priceFormat: { type: "volume" as const } }
              : {}),
          },
          paneIndex,
        );
        referenceSeries.setData(histogramData(indicators, key, positiveColor));
      } else {
        const series = addSeries(
          LineSeries,
          { ...options, visible: !hiddenSceneKeys.has(key) },
          paneIndex,
        );
        referenceSeries = series;
        sourceSeries.set(key, series);
        const data = indicatorData(indicators, key);
        series.setData(
          indicatorKey === "daily_blocked"
            ? data.map((point) =>
                "value" in point
                  ? {
                      ...point,
                      color: point.value === 1 ? "#ff626e" : "#13dfbe",
                    }
                  : point,
              )
            : data,
        );
        if (presentation.threshold_parameters?.length && run) {
          presentation.threshold_parameters.forEach((k) => {
            const threshold = JSON.stringify([paneIndex, k, parameters[k]]);
            if (parameters[k] != null && !thresholds.has(threshold)) {
              thresholds.add(threshold);
              series.createPriceLine({
                price: Number(parameters[k]),
                color: "#a1e766",
                lineWidth: 1,
                lineStyle: LineStyle.Dashed,
                axisLabelVisible: true,
                title: k,
              });
            }
          });
        }
      }
      if (referenceLevel !== undefined) {
        const referenceKey = JSON.stringify([
          paneIndex,
          "zero",
          referenceLevel,
        ]);
        if (!thresholds.has(referenceKey)) {
          thresholds.add(referenceKey);
          referenceSeries.createPriceLine({
            price: referenceLevel,
            color: "#9ca3af",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "Zero",
          });
        }
      }
      // addSeries creates the pane; configuring its scale earlier throws.
      if (isQuoteVolume)
        chart.priceScale("left", paneIndex).applyOptions({ visible: true });
    });

    if (volumeEnabled && volumeData.some((point) => "value" in point)) {
      describePane(getVolumePane(), "volume", "Volume", "#13dfbe");
      const volume = addSeries(
        HistogramSeries,
        {
          title: "",
          priceFormat: { type: "volume" },
          priceLineVisible: false,
          lastValueVisible: false,
          base: 0,
        },
        getVolumePane(),
      );
      volume.setData(volumeData);
      volume.setSeriesOrder(0);
    }
    if (equityEnabled && equity.length) {
      describePane(pane, "equity", "Patrimônio (USDT)", "#7caafc");
      const s = addSeries(
        LineSeries,
        {
          color: "#7caafc",
          title: "Patrimônio (USDT)",
          priceLineVisible: false,
        },
        pane++,
      );
      s.setData(equityData(equity));
    }
    const panes = chart.panes();
    const { height, paneHeights, scaleMargins } = chartPaneLayout(
      panes.map((_, index) => paneKinds.get(index) ?? "study"),
    );
    host.current.style.height = `${height}px`;
    if (!chart.autoSizeActive()) chart.applyOptions({ height });
    const executionLines = panes.map((p, index) => {
      p.setStretchFactor(paneHeights[index]);
      if (index > 0) {
        chart.priceScale("right", index).applyOptions({
          scaleMargins: scaleMargins[index],
        });
        if (hasQuoteVolume)
          chart.priceScale("left", index).applyOptions({
            scaleMargins: scaleMargins[index],
          });
      }
      const primitive = new ExecutionLinesPrimitive(candles);
      const heading = new ChartPaneHeading(paneHeadings.get(index) ?? []);
      p.attachPrimitive(primitive);
      p.attachPrimitive(heading);
      return { pane: p, primitive, heading };
    });
    executionLinesRef.current = executionLines.map(
      ({ primitive }) => primitive,
    );
    let queryAverage: ReturnType<typeof visibleAverageIndex> | undefined;
    let averageLine: IPriceLine | undefined;
    let active = true;
    const updateAverage = () => {
      if (!active) return;
      const range = chart.timeScale().getVisibleLogicalRange();
      let result: VisibleAverage | null = null;
      if (averageEnabledRef.current && range) {
        queryAverage ??= visibleAverageIndex(candles);
        result = queryAverage(range.from, range.to);
      }
      if (result) {
        const options = {
          price: Number(result.mean),
          color: "#f4a9d8",
          lineWidth: 2 as const,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          lineVisible: true,
          title: "Média visível (retrospectiva)",
        };
        if (averageLine) averageLine.applyOptions(options);
        else averageLine = price.createPriceLine(options);
      } else
        averageLine?.applyOptions({
          lineVisible: false,
          axisLabelVisible: false,
        });
      setAverage((previous) =>
        previous?.mean === result?.mean &&
        previous?.count === result?.count &&
        previous?.first === result?.first &&
        previous?.last === result?.last
          ? previous
          : result,
      );
    };
    updateAverageRef.current = updateAverage;
    chart.timeScale().subscribeVisibleLogicalRangeChange(updateAverage);
    if (restoreRange.current && originalRange.current) {
      chart.timeScale().setVisibleLogicalRange(originalRange.current);
    } else if (viewport.current?.candles === candles && viewport.current.range)
      chart.timeScale().setVisibleLogicalRange(viewport.current.range);
    else chart.timeScale().fitContent();
    restoreRange.current = false;
    updateAverage();
    return () => {
      viewport.current = {
        candles,
        range: chart.timeScale().getVisibleLogicalRange(),
      };
      saveChartRange(sessionId, "viewport", candles, viewport.current.range);
      if (scenePrimitive) price.detachPrimitive(scenePrimitive);
      if (updateSceneRef.current === updateScene) updateSceneRef.current = null;
      dailyActive = false;
      if (updateDayBoxesRef.current === updateDayBoxes)
        updateDayBoxesRef.current = null;
      if (dailyPrimitive) price.detachPrimitive(dailyPrimitive);
      styleActive = false;
      if (updateBarStyleRef.current === updateBarStyle)
        updateBarStyleRef.current = null;
      active = false;
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(updateAverage);
      if (updateAverageRef.current === updateAverage)
        updateAverageRef.current = null;
      if (averageLine) price.removePriceLine(averageLine);
      markersRef.current = null;
      executionLinesRef.current = [];
      for (const { pane, primitive, heading } of executionLines) {
        pane.detachPrimitive(primitive);
        pane.detachPrimitive(heading);
      }
      markers.detach();
      for (const remove of removeSeries.reverse()) remove();
    };
  }, [
    candles,
    indicators,
    equity,
    run,
    technicalEnabled,
    volumeEnabled,
    equityEnabled,
    seriesKeys,
    seriesLayouts,
    ratingVotes,
    hasQuoteVolume,
    preparedVolumeGroups,
    volumeData,
  ]);
  useLayoutEffect(
    () => () => {
      chartRef.current?.remove();
      chartRef.current = null;
      priceRef.current = null;
      loadedCandles.current = undefined;
    },
    [],
  );
  useEffect(() => {
    const markers = markersFor(
      events,
      signals && operationsEnabled,
      fills && operationsEnabled,
      feeRate,
    ).filter(
      (marker) =>
        !timeWindow ||
        (Number(marker.time) >= chartTime(timeWindow.start) &&
          Number(marker.time) <= chartTime(timeWindow.end)),
    );
    markersRef.current?.setMarkers(markers);
    for (const primitive of executionLinesRef.current)
      primitive.setMarkers(markers);
    setHoveredTrade(null);
    const chart = chartRef.current;
    if (!chart) return;
    const visibleIds = new Set(markers.map((marker) => marker.id));
    const visibleEvents = new Map(
      events
        .filter((event) => visibleIds.has(event.id))
        .map((event) => [event.id, event]),
    );
    const onCrosshairMove = (param: MouseEventParams<Time>) => {
      const event =
        typeof param.hoveredObjectId === "string"
          ? visibleEvents.get(param.hoveredObjectId)
          : undefined;
      const point = param.point;
      const container = host.current;
      if (
        !event ||
        !point ||
        !container ||
        point.x < 0 ||
        point.y < 0 ||
        point.x > container.clientWidth ||
        point.y > container.clientHeight
      ) {
        setHoveredTrade(null);
        return;
      }
      setHoveredTrade({ event, x: point.x, y: point.y });
    };
    chart.subscribeCrosshairMove(onCrosshairMove);
    return () => chart.unsubscribeCrosshairMove(onCrosshairMove);
  }, [
    candles,
    indicators,
    equity,
    run,
    events,
    showLatestPitchfork,
    timeWindow,
    signals,
    fills,
    feeRate,
    operationsEnabled,
    technicalEnabled,
    volumeEnabled,
    equityEnabled,
  ]);
  const activeLayers = [
    technicalEnabled && indicators.length > 0 && "Indicadores técnicos",
    volumeEnabled && hasCandleVolume && "Barras de volume",
    equityEnabled && equity.length > 0 && "Patrimônio",
    !isAnalysis(run) &&
      operationsEnabled &&
      onSignalsChange &&
      signals &&
      "Sinais",
    !isAnalysis(run) &&
      operationsEnabled &&
      onFillsChange &&
      fills &&
      "Execuções",
    wideBars && "Barras de Bollinger",
    dayBoxesEnabled &&
      `Caixas UTC · ${periodLabels[boxPeriod]}${boxHeikin ? " · Heikin Ashi" : ""}`,
    sceneEnabled && technicalEnabled && "Desenhos retrospectivos",
    averageEnabled && "Média visível",
  ].filter((label): label is string => typeof label === "string");
  const registeredCodes = run && (
    <div className="chart-registered-code">
      {isAnalysis(run) && analysisSelections(run).length ? (
        [
          ...new Set(
            analysisSelections(run).map((selection) => selection.indicator_id),
          ),
        ].map((code) => <code key={code}>{code}</code>)
      ) : (
        <code>{run.strategy_id}</code>
      )}
    </div>
  );
  return (
    <div>
      {technicalEnabled && (
        <RatingsTimeframesTable run={run} points={indicators} />
      )}
      {run?.diagnostics?.some((code) =>
        code.startsWith("MOCK_PRICE_TARGET:"),
      ) && (
        <p role="note">
          Demonstração de Price Target: dados simulados para teste. Não
          representam consenso real de mercado.
        </p>
      )}
      {run?.diagnostics?.some((code) =>
        code.startsWith("MOCK_OPEN_INTEREST:"),
      ) && (
        <p role="note">
          Fonte de demonstração de Open Interest. Consulte a origem para
          distinguir dados simulados de reproduções históricas. Não consulta o
          provedor em tempo real.
        </p>
      )}
      {run?.strategy_id === "TV_BAR_UP_DOWN@1" &&
        indicators.length > 0 &&
        indicators.every(
          (point) =>
            point.values.daily_peak == null &&
            point.values.daily_blocked == null,
        ) && (
          <p role="note" className="daily-boxes-summary">
            Este processamento não contém valores para os indicadores de
            controle diário. Gere um novo processamento para calculá-los.
          </p>
        )}
      <div
        className="chart-controls"
        onKeyDown={(e) => {
          if (optionsOpen && e.key === "Escape") {
            e.stopPropagation();
            setOptionsOpen(false);
            optionsButton.current?.focus();
          }
        }}
      >
        <div
          className="chart-toolbar"
          role="group"
          aria-label="Visualização do gráfico"
        >
          <div
            className="chart-navigation"
            role="group"
            aria-label="Zoom e enquadramento"
          >
            <button
              type="button"
              disabled={!candles.length}
              onClick={() => zoom(0.8)}
            >
              <Icon name="zoomIn" />
              Zoom +
            </button>
            <button
              type="button"
              disabled={!candles.length}
              onClick={() => zoom(1.25)}
            >
              <Icon name="zoomOut" />
              Zoom -
            </button>
            <button
              type="button"
              disabled={!candles.length}
              onClick={() => chartRef.current?.timeScale().fitContent()}
            >
              <Icon name="fit" />
              Ver tudo
            </button>
          </div>
          <div
            className="chart-time-window-actions"
            role="group"
            aria-label="Controles da janela de tempo"
          >
            <button
              type="button"
              className={`chart-time-window-trigger${timeWindow ? " is-active" : ""}`}
              aria-expanded={windowOpen && windowInfoVisible}
              aria-controls={windowId}
              title={
                windowOpen
                  ? "Fechar e restaurar a visualização anterior"
                  : "Configurar um período para visualizar no gráfico"
              }
              onClick={() => {
                if (windowOpen) closeWindow();
                else {
                  setWindowStart(
                    new Date(sourceCandles[0].open_time_ms)
                      .toISOString()
                      .slice(0, 23),
                  );
                  setWindowEnd(
                    new Date(sourceCandles.at(-1)!.open_time_ms)
                      .toISOString()
                      .slice(0, 23),
                  );
                  setWindowOpen(true);
                  setWindowInfoVisible(true);
                }
              }}
              disabled={!sourceCandles.length}
            >
              <Icon name={windowOpen ? "close" : "timeWindow"} />
              {windowOpen ? "Fechar janela de tempo" : "Janela de tempo"}
            </button>
            {windowOpen && (
              <button
                type="button"
                aria-label={
                  windowInfoVisible
                    ? "Recolher painel da janela de tempo"
                    : "Expandir painel da janela de tempo"
                }
                aria-expanded={windowInfoVisible}
                aria-controls={windowId}
                title="Recolher ou expandir o painel sem alterar o intervalo do gráfico"
                onClick={() => setWindowInfoVisible((visible) => !visible)}
              >
                <Icon name={windowInfoVisible ? "collapse" : "expand"} />
                {windowInfoVisible ? "Recolher painel" : "Expandir painel"}
              </button>
            )}
          </div>
          <button
            type="button"
            className="chart-options-trigger"
            ref={optionsButton}
            id={`${optionsId}-trigger`}
            aria-label="Camadas do gráfico"
            aria-expanded={optionsOpen}
            aria-controls={optionsId}
            onClick={() => setOptionsOpen(!optionsOpen)}
          >
            <Icon name="parameters" /> Camadas{" "}
            <span className="chart-options-count">{activeLayers.length}</span>
          </button>
          <button
            className="chart-export"
            aria-label={
              viewPdfBusy
                ? "Exportando visualização…"
                : "Exportar PDF da visualização"
            }
            type="button"
            data-html2canvas-ignore="true"
            disabled={viewPdfBusy}
            onClick={async () => {
              const panel = host.current?.closest(".chart-panel");
              if (!(panel instanceof HTMLElement)) return;
              setViewPdfBusy(true);
              setViewPdfError(undefined);
              try {
                const { exportChartView } = await import("../chartViewPdf");
                await exportChartView(panel, run?.id ?? "grafico");
              } catch {
                setViewPdfError("Não foi possível exportar a visualização.");
              } finally {
                setViewPdfBusy(false);
              }
            }}
          >
            <Icon name="pdf" />
            {viewPdfBusy ? "Exportando visualização…" : "Exportar PDF"}
          </button>
        </div>
        {windowOpen && (
          <form
            id={windowId}
            className="chart-time-window"
            hidden={!windowInfoVisible}
            aria-label="Configurar janela de tempo"
            onSubmit={(event) => {
              event.preventDefault();
              const range = draftRange();
              if (range) applyRange(range);
            }}
          >
            <div className="time-window-heading">
              <div className="time-window-title">
                <span className="time-window-heading-icon">
                  <Icon name="timeWindow" standalone />
                </span>
                <div>
                  <strong>Janela de tempo</strong>
                  <p>Defina um período ou utilize uma janela salva.</p>
                </div>
              </div>
              <span
                className={`time-window-state${timeWindow ? " is-active" : ""}`}
              >
                <Icon name={timeWindow ? "filter" : "candles"} />
                {timeWindow ? "Recorte ativo" : "Período completo"}
              </span>
            </div>
            <fieldset className="time-window-period">
              <legend>
                <Icon name="clock" /> Período de visualização{" "}
                <span className="time-window-timezone">UTC</span>
              </legend>
              <div className="time-window-fields">
                <label>
                  Tempo inicial (UTC)
                  <input
                    type="datetime-local"
                    step="0.001"
                    required
                    value={windowStart}
                    onChange={(e) => setWindowStart(e.target.value)}
                  />
                </label>
                <label>
                  Tempo final (UTC)
                  <input
                    type="datetime-local"
                    step="0.001"
                    required
                    value={windowEnd}
                    onChange={(e) => setWindowEnd(e.target.value)}
                  />
                </label>
                <button type="submit" className="primary">
                  <Icon name={timeWindow ? "refresh" : "run"} />
                  {timeWindow ? "Atualizar janela" : "Iniciar janela"}
                </button>
              </div>
              <p className="time-window-range-summary" aria-live="polite">
                {timeWindow ? (
                  <>
                    <Icon name="check" /> {utc(timeWindow.start)} —{" "}
                    {utc(timeWindow.end)}{" "}
                    <strong>{candles.length} candles</strong>
                  </>
                ) : (
                  "Os limites incluem a abertura do primeiro e do último candle."
                )}
              </p>
              {windowError && (
                <p className="time-window-error" role="alert">
                  <Icon name="warning" /> {windowError}
                </p>
              )}
            </fieldset>
            {sessionId && (
              <SavedTimeWindows
                sessionId={sessionId}
                defaultName={
                  timeWindow
                    ? `${utc(timeWindow.start)} — ${utc(timeWindow.end)}`
                    : undefined
                }
                getRange={draftRange}
                onUse={(range) => {
                  setWindowStart(
                    new Date(range.start_time_ms).toISOString().slice(0, 23),
                  );
                  setWindowEnd(
                    new Date(range.end_time_ms).toISOString().slice(0, 23),
                  );
                  applyRange(range);
                }}
              />
            )}
            <p className="time-window-help">
              <Icon name="details" />
              <span>
                Os indicadores mantêm os valores do período completo. Ao fechar
                a janela, o gráfico volta à visualização anterior.
              </span>
            </p>
          </form>
        )}
        {timeWindow && !windowInfoVisible && (
          <div
            className="time-window-compact-summary"
            role="status"
            aria-label="Intervalo da janela ativa"
          >
            <span className="time-window-compact-label">
              <Icon name="timeWindow" /> Recorte ativo
            </span>
            <span className="time-window-compact-range">
              <time dateTime={new Date(timeWindow.start).toISOString()}>
                {utc(timeWindow.start)}
              </time>
              <span>até</span>
              <time dateTime={new Date(timeWindow.end).toISOString()}>
                {utc(timeWindow.end)}
              </time>
            </span>
            <strong>{candles.length} candles</strong>
          </div>
        )}
        <div
          className="chart-active-layers"
          aria-label="Camadas ativas do gráfico"
        >
          {registeredCodes}
          <div className="chart-layer-status">
            <span>Ativas:</span>
            <div className="chart-layer-list">
              {activeLayers.length ? (
                activeLayers.map((label) => (
                  <span className="chart-layer-chip" key={label}>
                    {label}
                  </span>
                ))
              ) : (
                <span>Nenhuma camada adicional</span>
              )}
            </div>
          </div>
        </div>
        <div
          className="chart-display-options"
          id={optionsId}
          hidden={!optionsOpen}
          role="region"
          aria-labelledby={`${optionsId}-trigger`}
        >
          <fieldset className="chart-option-group">
            <legend>Camadas do gráfico</legend>
            <label className="toggle">
              <input
                type="checkbox"
                checked={technicalEnabled}
                onChange={(e) => setTechnicalEnabled(e.target.checked)}
              />
              Indicadores técnicos
            </label>
            {!isAnalysis(run) && (
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={operationsEnabled}
                  onChange={(e) => setOperationsEnabled(e.target.checked)}
                />
                Indicadores de compra/venda
              </label>
            )}
            <label className="toggle">
              <input
                type="checkbox"
                checked={volumeEnabled}
                onChange={(e) => setVolumeEnabled(e.target.checked)}
              />
              Barras de volume
            </label>
            {equity.length > 0 && (
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={equityEnabled}
                  onChange={(e) => setEquityEnabled(e.target.checked)}
                />
                Patrimônio
              </label>
            )}
          </fieldset>
          {!isAnalysis(run) && onSignalsChange && onFillsChange && (
            <fieldset className="chart-option-group">
              <legend>Eventos</legend>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={signals}
                  disabled={!operationsEnabled}
                  onChange={(e) => onSignalsChange(e.target.checked)}
                />{" "}
                <Icon name="signal" /> Sinais
              </label>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={fills}
                  disabled={!operationsEnabled}
                  onChange={(e) => onFillsChange(e.target.checked)}
                />{" "}
                <Icon name="check" /> Execuções
              </label>
            </fieldset>
          )}
          <fieldset className="chart-option-group">
            <legend>Barras</legend>
            <label className="toggle">
              <input
                type="checkbox"
                aria-label="Mostrar Barras de Bollinger com pavios largos"
                checked={wideBars}
                onChange={(e) => toggleWideBars(e.target.checked)}
              />
              Barras de Bollinger
            </label>
            {wideBars && (
              <button
                type="button"
                disabled={!candles.length}
                onClick={() =>
                  chartRef.current?.timeScale().setVisibleLogicalRange({
                    from: Math.max(0, candles.length - 60),
                    to: Math.max(0, candles.length - 1),
                  })
                }
              >
                Últimos 60 candles
              </button>
            )}
          </fieldset>
          <fieldset className="chart-option-group">
            <legend>Caixas UTC</legend>
            <label className="toggle">
              <input
                type="checkbox"
                aria-label="Mostrar caixas diárias UTC"
                checked={dayBoxesEnabled}
                onChange={(e) => toggleDayBoxes(e.target.checked)}
              />
              Caixas de períodos UTC
            </label>
            {dayBoxesEnabled && (
              <>
                <label>
                  Período das caixas
                  <select
                    aria-label="Período das caixas UTC"
                    value={boxPeriod}
                    onChange={(e) => {
                      const value = e.target.value as BoxPeriod;
                      boxPeriodRef.current = value;
                      setBoxPeriod(value);
                      updateDayBoxesRef.current?.();
                    }}
                  >
                    {Object.entries(periodLabels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="toggle">
                  <input
                    type="checkbox"
                    aria-label="Heikin Ashi nas caixas de período"
                    checked={boxHeikin}
                    onChange={(e) => {
                      boxHeikinRef.current = e.target.checked;
                      setBoxHeikin(e.target.checked);
                      updateDayBoxesRef.current?.();
                    }}
                  />
                  Heikin Ashi nas caixas
                </label>
              </>
            )}
          </fieldset>
          <fieldset className="chart-option-group">
            <legend>Desenhos</legend>
            {pitchforkSelections(run).length > 0 && (
              <>
                <label className="toggle">
                  <input
                    type="checkbox"
                    aria-label="Exibir somente o último garfo confirmado"
                    checked={showLatestPitchfork}
                    disabled={!canShowLatestPitchfork(run)}
                    onChange={(event) =>
                      setLatestPitchforkOnly(event.target.checked)
                    }
                  />
                  Exibir somente o último garfo confirmado
                </label>
                <p className="muted">
                  {canShowLatestPitchfork(run)
                    ? "Usa as últimas âncoras confirmadas até o fim da janela aplicada. As linhas começam na confirmação de C; o histórico calculado é preservado."
                    : "Inclua as séries Origem A, Origem B e Origem C no processamento para utilizar esta opção."}
                </p>
              </>
            )}
            <label className="toggle">
              <input
                type="checkbox"
                aria-label="Desenhos retrospectivos do relatório"
                checked={sceneEnabled}
                onChange={(e) => {
                  sceneEnabledRef.current = e.target.checked;
                  setSceneEnabled(e.target.checked);
                  updateSceneRef.current?.();
                }}
              />
              Desenhos retrospectivos
            </label>
            {sceneEnabled && technicalEnabled && (
              <button
                type="button"
                onClick={() =>
                  chartRef.current?.timeScale().setVisibleLogicalRange({
                    from: Math.max(0, candles.length - 240),
                    to: candles.length + 30,
                  })
                }
              >
                Ver projeções
              </button>
            )}
          </fieldset>
          <fieldset className="chart-option-group">
            <legend>Média</legend>
            <label className="toggle">
              <input
                type="checkbox"
                aria-label="Mostrar média dos fechamentos visíveis"
                checked={averageEnabled}
                onChange={(e) => toggleAverage(e.target.checked)}
              />
              Média visível
            </label>
            {averageEnabled && (
              <button
                type="button"
                disabled={!candles.length}
                onClick={() =>
                  chartRef.current?.timeScale().setVisibleLogicalRange({
                    from: Math.max(0, candles.length - 240),
                    to: Math.max(0, candles.length - 1),
                  })
                }
              >
                Últimos 240 candles
              </button>
            )}
          </fieldset>
        </div>
      </div>
      {sceneEnabled && technicalEnabled && (
        <p className="daily-boxes-summary">
          Apresentação retrospectiva:{" "}
          {sceneNotes.length
            ? sceneNotes.join(" ")
            : "Selecione um estudo geométrico e suas saídas de origem temporal para desenhar objetos."}{" "}
          Sem alteração dos sinais ou das séries persistidas.
        </p>
      )}
      {viewPdfError && <p role="alert">{viewPdfError}</p>}
      {sceneEnabled && technicalEnabled && activeGaps.length > 0 && (
        <details className="daily-boxes-summary">
          <summary>Gaps ativos ({activeGaps.length})</summary>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Origem UTC</th>
                  <th>Inferior</th>
                  <th>Superior</th>
                  <th>Direção</th>
                </tr>
              </thead>
              <tbody>
                {activeGaps.slice(0, gapLimit).map((gap, i) => (
                  <tr key={i}>
                    <td>{utc(gap.origin_time_ms)}</td>
                    <td>{format(gap.lower)}</td>
                    <td>{format(gap.upper)}</td>
                    <td>{gap.up ? "Alta" : "Baixa"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {gapLimit < activeGaps.length && (
            <button
              type="button"
              onClick={() => setGapLimit((value) => value + 100)}
            >
              Mostrar mais 100 gaps
            </button>
          )}
        </details>
      )}

      {wideBars && (
        <p className="bollinger-bars-note">
          Barras de Bollinger: os mesmos dados OHLC, com corpo e pavios da mesma
          largura. É um modo visual, sem cálculo de bandas estatísticas.
        </p>
      )}
      {dayBoxesEnabled && (
        <UTCDayBoxesSummary
          boxes={dayBoxes}
          period={boxPeriod}
          heikinAshi={boxHeikin}
        />
      )}
      {averageEnabled && (
        <div className="visible-average-summary">
          <output
            aria-label="Resumo da média visível"
            data-count={average?.count ?? 0}
            data-first={average?.first}
            data-last={average?.last}
            data-mean={average?.mean}
          >
            {average
              ? `${average.count} candles · Média (até 12 casas): ${format(average.mean)} · ${utc(average.first)} a ${utc(average.last)}`
              : "Nenhum candle válido na área visível."}
          </output>
          <p className="muted">
            Visualização retrospectiva: muda com zoom e rolagem. Não integra
            sinais nem exportações do processamento.
          </p>
        </div>
      )}
      {((volumeEnabled && hasCandleVolume) ||
        (technicalEnabled && volumeLegend.length > 0)) && (
        <div
          className="chart-volume-legend"
          role="group"
          aria-label="Legenda do painel de volume"
        >
          {volumeEnabled && hasCandleVolume && (
            <span>
              <i className="chart-volume-bars-key" aria-hidden="true" />
              Volume por candle · ativo base · eixo direito
            </span>
          )}
          {technicalEnabled &&
            volumeLegend.map((item) => (
              <span key={item.key}>
                <i style={{ backgroundColor: item.color }} aria-hidden="true" />
                {item.label} ·{" "}
                {item.quoteVolume
                  ? "moeda de cotação · eixo esquerdo"
                  : "ativo base · eixo direito"}
              </span>
            ))}
        </div>
      )}
      {technicalEnabled && ratingVoteGroups.length > 0 && (
        <div className="chart-rating-details">
          <p>
            Technical Ratings: o resumo mostra as notas geral, de médias e de
            osciladores. Selecione um voto para examiná-lo em um painel
            separado.
          </p>
          {ratingVoteGroups.map(([group, votes]) => (
            <label key={group}>
              Detalhar voto · {group}
              <select
                value={
                  votes.some((vote) => vote.key === ratingVotes[group])
                    ? ratingVotes[group]
                    : ""
                }
                onChange={(event) =>
                  setRatingVotes({
                    ...ratingVotes,
                    [group]: event.target.value,
                  })
                }
              >
                <option value="">Somente resumo</option>
                {votes.map((vote) => (
                  <option key={vote.key} value={vote.key}>
                    {vote.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <small>
            Votos: −1 venda · 0 neutro · +1 compra. Zoom e rolagem
            sincronizados.
          </small>
        </div>
      )}
      <p className="chart-pane-hint">
        Arraste as divisórias para ajustar a altura dos painéis. Zoom e
        navegação no tempo são sincronizados.
      </p>
      <div
        className="chart-container"
        onMouseLeave={() => setHoveredTrade(null)}
      >
        <div
          ref={host}
          className="chart"
          role="img"
          aria-label="Gráfico de candles com indicadores e painéis sincronizados"
        />
        {hoveredTrade && (
          <div
            role="tooltip"
            className="chart-trade-tooltip"
            style={{
              left: Math.max(
                8,
                Math.min(
                  hoveredTrade.x + 16,
                  (host.current?.clientWidth ?? 0) - 288,
                ),
              ),
              top:
                hoveredTrade.y > 240
                  ? hoveredTrade.y - 16
                  : hoveredTrade.y + 16,
              transform: hoveredTrade.y > 240 ? "translateY(-100%)" : undefined,
            }}
          >
            <strong>
              {hoveredTrade.event.side === "BUY" ? "Compra" : "Venda"}
              {hoveredTrade.event.reason && ` · ${hoveredTrade.event.reason}`}
            </strong>
            <dl>
              {hoveredTrade.event.price != null && (
                <>
                  <dt>Preço</dt>
                  <dd>
                    <strong>{format(hoveredTrade.event.price)}</strong>
                  </dd>
                </>
              )}
              {hoveredTrade.event.quantity != null && (
                <>
                  <dt>Quantidade</dt>
                  <dd>{format(hoveredTrade.event.quantity)}</dd>
                </>
              )}
            </dl>
          </div>
        )}
      </div>
      <div className="chart-credit">
        Gráficos por{" "}
        <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
          TradingView Lightweight Charts™ <Icon name="external" standalone />
        </a>{" "}
        {isAnalysis(run)
          ? "· Horários em UTC · Valores conhecidos no fechamento"
          : "· Horários em UTC · ↑ Compra · ↓ Venda · Seta simples: sinal · Seta dentro do círculo: execução · Sinais e compras: cinza · Venda executada: verde = lucro líquido, vermelho = prejuízo, cinza = zero ou indisponível"}
      </div>
    </div>
  );
}
