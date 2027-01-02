import { reportBars } from "./pdfCandles";
import {
  prepareAnalysisSourcePdfs,
  type AnalysisPdfSource,
} from "./analysisSourcePdf";
export { reportBars } from "./pdfCandles";
import {
  prepareSecondaryPdf,
  drawSecondaryPdf,
  type SecondaryPdfSource,
} from "./secondaryPdf";
import {
  parseSecondarySignals,
  secondaryExecutionInterval,
  usesFastSecondaryExecutionClock,
} from "./secondarySignals";
import { reportScene } from "./reportScene";
import { drawPdfScene } from "./pdfScene";
import {
  calendarSelections,
  calendarMonths,
  calendarMetrics,
  calendarOutput,
} from "./seasonality";
import { drawPdfTableRows, preparePdfTableRows } from "./pdfTable";
import { isAnalysis, analysisSelections, analysisTimeWindow } from "./analysis";
import {
  analysisOutputs,
  analysisCalculationSource,
  analysisParameterLabel,
  analysisParameterText,
} from "./analysisPresentation";
import {
  canShowLatestPitchfork,
  latestPitchforkPoints,
} from "./pitchforkPresentation";
import { isMinuteSource } from "./indicatorSources";
import { eventDetails } from "./eventPresentation";
import {
  isAuxiliaryParameter,
  runAuxiliaryFiles,
  ruleLabel,
  runCombination,
} from "./combinations";
import { jsPDF } from "jspdf";
import { version } from "../package.json";
import { validPdfTimeWindow } from "./pdfTimeWindow";
import {
  prepareAnalysisPdf,
  prepareReportPanels,
  drawAnalysisPdf,
  preparePdfTradeMarkers,
  drawPdfTradeLegend,
  drawPdfExecutionLines,
  drawPdfSeries,
  configurePdfSeries,
  drawPdfThresholds,
  isPdfPriceOverlay,
  pdfMutedColor,
  PDF_TRADE_MARKER_STYLE,
} from "./analysisPdf";
import { prepareBacktestPdf } from "./backtestPdf";
import { chartPaneHeights } from "./chartPaneLayout";
import type {
  Candle,
  CombinationDefinition,
  Dataset,
  Equity,
  Indicator,
  IndicatorDefinition,
  Run,
  Session,
  Strategy,
  TradeEvent,
  TimeWindowRange,
} from "./types";
import { financialSummaryOrder, summaryLabel } from "./financialSummary";
import {
  datasetName,
  format,
  parameterLabel,
  parameterDisplayValue,
  rateToPercent,
  utc,
} from "./utils";

export interface RunReport {
  session: Session;
  dataset: Dataset;
  run: Run;
  strategyName: string;
  strategies?: Strategy[];
  indicatorCatalog?: IndicatorDefinition[];
  candles: Candle[];
  secondary?: SecondaryPdfSource;
  analysisSources?: AnalysisPdfSource[];
  events: TradeEvent[];
  equity: Equity[];
  indicators?: Indicator[];
  generatedAt?: Date;
  selectedTimeWindow?: TimeWindowRange;
  latestPitchforkOnly?: boolean;
  retrospectiveOverlays?: boolean;
  volumeEnabled?: boolean;
}

export function buildRunPdf(report: RunReport) {
  const { session, dataset, run, candles, events, equity } = report;
  const window = isAnalysis(run) ? analysisTimeWindow(run) : undefined;
  const period = window ?? dataset;
  const selectedTimeWindow = validPdfTimeWindow(report.selectedTimeWindow)
    ? { ...report.selectedTimeWindow }
    : undefined;
  const showLatestPitchfork =
    !!report.latestPitchforkOnly && canShowLatestPitchfork(run);
  const displayedIndicators = showLatestPitchfork
    ? latestPitchforkPoints(
        run,
        report.indicators ?? [],
        selectedTimeWindow?.end_time_ms,
      )
    : (report.indicators ?? []);
  const selectedWindowLabel = selectedTimeWindow
    ? `${utc(selectedTimeWindow.start_time_ms)} a ${utc(selectedTimeWindow.end_time_ms)}`
    : undefined;
  const issuedAt = utc((report.generatedAt ?? new Date()).getTime());
  if (run.status !== "completed" || (!run.summary && !isAnalysis(run)))
    throw new Error("O PDF está disponível para processamentos concluídos.");
  const analysis = isAnalysis(run)
    ? prepareAnalysisPdf(run, dataset, report.indicators ?? [], candles)
    : undefined;
  const backtest =
    !isAnalysis(run) && report.indicators !== undefined
      ? prepareBacktestPdf(run, dataset, report.indicators, candles)
      : undefined;
  const inChartWindow = (point: { open_time_ms: number }) =>
    !selectedTimeWindow ||
    (point.open_time_ms >= selectedTimeWindow.start_time_ms &&
      point.open_time_ms <= selectedTimeWindow.end_time_ms);
  const chartCandles = candles.filter(inChartWindow);
  const chartIndicators = displayedIndicators.filter(inChartWindow);
  const chartEquity = equity.filter(inChartWindow);
  if (selectedTimeWindow && !chartCandles.length)
    throw new Error(
      "A janela selecionada não contém candles deste processamento.",
    );
  const secondaryChart =
    report.secondary && !isAnalysis(run)
      ? prepareSecondaryPdf(
          run,
          report.secondary,
          chartCandles,
          events,
          session.fee_rate,
        )
      : undefined;
  const analysisSourceCharts = isAnalysis(run)
    ? prepareAnalysisSourcePdfs(
        run,
        dataset,
        candles,
        report.analysisSources ?? [],
        chartCandles,
      )
    : [];
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
    compress: true,
  });
  doc.setProperties({
    title: `CandleLab | ${isAnalysis(run) ? "Análise de indicadores" : "Backtest histórico"} | ${run.id}`,
    author: "CandleLab",
    subject: session.name,
  });
  const margin = 14;
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const contentWidth = width - margin * 2;
  const bottom = height - 17;
  let y = 30;
  const text = (value: string, x: number, top: number, size = 9) => {
    doc.setFontSize(size).setTextColor("#182d3c").text(value, x, top);
  };
  const header = () => {
    doc.setFillColor("#0c2632").rect(0, 0, width, 21, "F");
    doc.setFillColor("#14b8a6").rect(0, 21, width, 1, "F");
    doc.setFont("helvetica", "bold").setTextColor("#ffffff").setFontSize(15);
    doc.text("CandleLab", margin, 14);
    doc
      .setFontSize(9)
      .text(
        isAnalysis(run) ? "ANÁLISE DE INDICADORES" : "BACKTEST HISTÓRICO",
        width - margin,
        13,
        { align: "right" },
      );
    doc.setFont("helvetica", "normal");
  };
  const newPage = () => {
    doc.addPage();
    header();
    y = 30;
  };
  const title = (value: string, indent = 0) => {
    doc.setFont("helvetica", "bold").setFontSize(12);
    const lines: string[] = doc.splitTextToSize(value, contentWidth - indent);
    if (y + lines.length * 5 + 19 > bottom) newPage();
    doc.setFont("helvetica", "bold");
    lines.forEach((line) => {
      text(line, margin + indent, y, 12);
      y += 5;
    });
    doc.setFont("helvetica", "normal");
    doc.setFillColor("#14b8a6").rect(margin + indent, y - 1, 12, 0.7, "F");
    y += 4;
  };
  const paragraph = (value: string) => {
    doc.setFont("helvetica", "normal").setFontSize(9);
    const lines: string[] = doc.splitTextToSize(value, contentWidth);
    lines.forEach((line) => {
      if (y + 5 > bottom) newPage();
      text(line, margin, y);
      y += 4.5;
    });
    y += 5;
  };
  const table = (
    heading: string,
    headings: string[],
    rows: string[][],
    widths: number[],
    indent = 0,
  ) => {
    const prepared = preparePdfTableRows(doc, rows, widths, {
      fontSize: 9,
      cellPadding: 4,
      lineHeight: 4,
      rowPadding: 2,
    });
    doc.setFont("helvetica", "bold").setFontSize(12);
    const headerHeight =
      doc.splitTextToSize(heading, contentWidth - indent).length * 5 + 16;
    y = drawPdfTableRows(prepared, {
      y,
      bottom,
      pageTop: 30,
      headerHeight,
      splitRows: { lineHeight: 4, rowPadding: 2, pageCapacity: bottom - 55 },
      newPage,
      header: (top, continuation) => {
        y = top;
        title(continuation ? `${heading} (continuação)` : heading, indent);
        doc
          .setFillColor("#e9f0f3")
          .rect(margin + indent, y - 4, contentWidth - indent, 8, "F");
        let x = margin + indent;
        doc.setFont("helvetica", "bold");
        headings.forEach((label, i) => {
          text(label, x + 2, y + 1);
          x += widths[i];
        });
        doc.setFont("helvetica", "normal");
        return y + 9;
      },
      row: (cells, index, top, height) => {
        if (index % 2 === 0)
          doc
            .setFillColor("#f4f7f9")
            .rect(margin + indent, top - 3, contentWidth - indent, height, "F");
        let x = margin + indent;
        cells.forEach((cell, i) => {
          cell.forEach((line, j) => text(line, x + 2, top + j * 4));
          x += widths[i];
        });
        doc
          .setDrawColor("#d7e1e6")
          .setLineWidth(0.2)
          .line(
            margin + indent,
            top + height - 3,
            width - margin,
            top + height - 3,
          );
      },
    });
    y += 3;
  };
  const snapshot = runCombination(run);
  const kindLabel = (definition: CombinationDefinition) =>
    definition.kind === "strategy"
      ? "Configuração personalizada"
      : definition.kind === "preset"
        ? "Combinação salva - receita publicada"
        : "Combinação salva - composição livre";
  const parameterRows = (
    parameters: Record<string, string | number>,
    strategyId: string | null,
  ): string[][] => {
    const rows = Object.entries(parameters)
      .filter(([key]) => !isAuxiliaryParameter(key))
      .map(([key, value]) => [
        parameterLabel(
          key,
          report.strategies?.find((strategy) => strategy.id === strategyId),
        ),
        format(
          parameterDisplayValue(
            value,
            report.strategies?.find((strategy) => strategy.id === strategyId)
              ?.parameters_schema.properties[key],
          ),
        ),
      ]);
    return rows.length ? rows : [["Parâmetros", "Sem parâmetros adicionais."]];
  };
  header();
  title("Relatório de processamento");
  paragraph(snapshot?.name ?? report.strategyName);
  const overview = isAnalysis(run)
    ? [
        [
          selectedTimeWindow ? "Candles nos gráficos" : "Candles no relatório",
          String(chartCandles.length),
        ],
        [
          "Séries de indicadores",
          String(Object.keys(run.series_metadata ?? {}).length),
        ],
        ["Ativo de referência", `${dataset.base_asset}/${dataset.quote_asset}`],
        ["Intervalo dos candles", dataset.interval],
      ]
    : [
        [
          "Patrimônio final",
          `${Number(run.summary!.final_equity).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ${dataset.quote_asset}`,
        ],
        [
          "Retorno",
          run.summary!.return_pct == null
            ? "-"
            : `${Number(run.summary!.return_pct).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`,
        ],
        [
          "Drawdown máximo",
          run.summary!.max_drawdown_pct == null
            ? "-"
            : `${Number(run.summary!.max_drawdown_pct).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`,
        ],
        ["Trades encerrados", format(run.summary!.closed_trades)],
      ];
  const cardWidth = (contentWidth - 15) / 4;
  const cardHeight = isAnalysis(run) ? 21 : 25;
  if (y + cardHeight + 7 > bottom) newPage();
  overview.forEach(([label, value], index) => {
    const x = margin + index * (cardWidth + 5);
    doc
      .setFillColor("#f0f5f7")
      .roundedRect(x, y, cardWidth, cardHeight, 2, 2, "F");
    text(label, x + 4, y + 7, 8);
    doc.setFont("helvetica", "bold");
    // Fit long asset symbols or amounts without colliding with adjacent cards.
    const size = Math.min(
      16,
      (16 * (cardWidth - 8)) /
        Math.max(1, doc.setFontSize(16).getTextWidth(value)),
    );
    text(value, x + 4, y + cardHeight - 7, size);
    doc.setFont("helvetica", "normal");
  });
  y += cardHeight + 6;
  if (!isAnalysis(run)) {
    text(
      "Destaques arredondados a até 2 casas decimais. Valores completos no resumo financeiro.",
      margin,
      y,
      8,
    );
    y += 9;
  }
  const secondary = parseSecondarySignals(run.policy?.secondary_signals);
  if (run.policy?.secondary_signals || run.policy?.secondary_dataset_id) {
    table(
      "Intervalos dos sinais e das execuções",
      ["Campo", "Configuração preservada"],
      [
        [
          "Intervalo dos sinais",
          run.policy.secondary_interval ?? secondary?.interval ?? "-",
        ],
        [
          "Fonte secundária",
          run.policy.secondary_dataset_id ?? secondary?.dataset_id ?? "-",
        ],
        ["Intervalo das execuções", secondaryExecutionInterval(run) ?? "-"],
        ["Contrato secundário", run.policy.secondary_contract ?? "Histórico"],
        ...(usesFastSecondaryExecutionClock(run)
          ? [["Reação rápida", "Ativada — próxima abertura secundária"]]
          : []),
        ...(run.policy.secondary_cooldown_policy
          ? [["Base da pausa", "Intervalo entre compras executadas"]]
          : []),
        ...(run.policy.secondary_pivot_policy
          ? [
              [
                "Consumo do pivô",
                "Por preenchimento enquanto comprado; por toque enquanto em caixa",
              ],
            ]
          : []),
        [
          "Base do aquecimento",
          (run.policy.secondary_warmup_basis ?? secondary?.warmup_basis) ===
          "primary"
            ? "Alinhado ao principal"
            : "Candles secundários",
        ],
        [
          "Candles de aquecimento efetivos",
          run.policy.secondary_effective_warmup_bars ?? "Histórico",
        ],
        ["Hash da fonte", run.policy.secondary_content_hash ?? "-"],
        ...(secondary
          ? [
              [
                "Tendência do principal",
                secondary.trend_filter === false
                  ? "Desativada"
                  : `${secondary.context_period} candles fechados`,
              ],
              [
                "Confirmação de entrada",
                secondary.confirmation_filter === false
                  ? "Desativada"
                  : `${secondary.confirmations} fechamentos de alta`,
              ],
              [
                "Pausa entre entradas",
                secondary.cooldown_filter === false
                  ? "Desativada"
                  : `${secondary.cooldown_bars} candles secundários`,
              ],
              [
                "Corpo mínimo",
                secondary.body_filter === false
                  ? "Desativado"
                  : secondary.min_body_ratio,
              ],
            ]
          : [
              [
                "Filtros de entrada",
                "Configuração histórica indisponível ou inválida",
              ],
            ]),
      ],
      [80, contentWidth - 80],
    );
  }
  if (isAnalysis(run)) {
    table(
      "Contexto do processamento",
      ["Campo", "Informação", "Campo", "Informação"],
      [
        [
          "Sessão",
          session.name,
          "Mercado",
          `${dataset.base_asset}/${dataset.quote_asset} | ${dataset.interval}`,
        ],
        [
          "Conjunto",
          datasetName(dataset),
          "Análise executada (ID)",
          run.strategy_id,
        ],
        ...(window
          ? [
              [
                "Janela salva",
                window.name,
                "Candles processados",
                window.candle_count.toLocaleString("pt-BR"),
              ],
            ]
          : []),
        [
          "Primeiro candle (UTC)",
          utc(period.first_open_time_ms),
          "Último candle (UTC)",
          utc(period.last_open_time_ms),
        ],
        ...(selectedWindowLabel
          ? [
              [
                "Janela dos gráficos (UTC)",
                selectedWindowLabel,
                "Origem da janela",
                "Seleção atual do gráfico",
              ],
            ]
          : []),
        [
          "Processamento",
          run.id,
          "Tipo de configuração",
          "Análise independente de indicadores",
        ],
      ],
      [43, contentWidth / 2 - 43, 43, contentWidth / 2 - 43],
    );
  } else {
    table(
      "Identificação",
      ["Campo", "Informação"],
      [
        ["Sessão", session.name],
        ["Processamento", run.id],
        ...(selectedWindowLabel
          ? [["Janela dos gráficos (UTC)", selectedWindowLabel]]
          : []),
        [
          "Tipo de configuração",
          isAnalysis(run)
            ? "Análise independente de indicadores"
            : snapshot
              ? kindLabel(snapshot)
              : "Estratégia do catálogo",
        ],
        ["Nome de referência", snapshot?.name ?? report.strategyName],
        [
          isAnalysis(run)
            ? "Análise executada (ID)"
            : "Estratégia executada (ID)",
          run.strategy_id,
        ],
        ...(run.combination_snapshot
          ? [["Cadastro de origem (ID)", run.combination_snapshot.id]]
          : []),
        ...(snapshot?.kind !== "custom" && snapshot?.strategy_id
          ? [["Estratégia base (ID)", snapshot.strategy_id]]
          : []),
        ["Conjunto", datasetName(dataset)],
        [
          "Mercado",
          `${dataset.base_asset}/${dataset.quote_asset} | ${dataset.interval} | ${candles.length} candles`,
        ],
        [
          "Período (UTC)",
          `${utc(period.first_open_time_ms)} a ${utc(period.last_open_time_ms)}`,
        ],
      ],
      [48, contentWidth - 48],
    );
  }
  if (selectedTimeWindow)
    paragraph(
      `Gráficos limitados à janela selecionada: ${chartCandles.length} de ${candles.length} candles. Os indicadores mantêm os valores calculados com seu histórico de aquecimento.` +
        (isAnalysis(run)
          ? ""
          : " O resumo financeiro e o histórico de sinais e execuções correspondem ao processamento completo."),
    );
  if (!isAnalysis(run)) {
    newPage();
    table(
      "Condições da simulação",
      ["Condição", "Valor"],
      [
        [
          "Caixa inicial do processamento",
          `${format(run.summary!.initial_cash)} ${dataset.quote_asset}`,
        ],
        [
          "Taxa por preenchimento da sessão",
          `${format(rateToPercent(session.fee_rate))}%`,
        ],
        ...runAuxiliaryFiles(run),
      ],
      [80, contentWidth - 80],
    );
  }
  if (!isAnalysis(run)) {
    const summaryOrder = financialSummaryOrder(run.summary!);
    table(
      "Resumo financeiro",
      ["Métrica", "Valor", "Métrica", "Valor"],
      Array.from({ length: Math.ceil(summaryOrder.length / 2) }, (_, index) => {
        const metric = (key: (typeof summaryOrder)[number] | undefined) => {
          if (!key) return ["", ""];
          const value = run.summary![key];
          const unit =
            value == null
              ? ""
              : key.endsWith("_pct")
                ? "%"
                : typeof value === "number" || key === "final_position_qty"
                  ? ""
                  : ` ${dataset.quote_asset}`;
          return [
            summaryLabel(key, run.policy?.secondary_interval),
            format(value) + unit,
          ];
        };
        return [
          ...metric(summaryOrder[index]),
          ...metric(summaryOrder[index + Math.ceil(summaryOrder.length / 2)]),
        ];
      }),
      [58, contentWidth / 2 - 58, 58, contentWidth / 2 - 58],
    );
    if (run.policy?.secondary_interval)
      paragraph(
        `O drawdown considera fechamentos de ${run.policy.secondary_interval}; a curva exibida usa fechamentos de ${dataset.interval} e pode ocultar oscilações intermediárias.`,
      );
  }
  if (!isAnalysis(run))
    paragraph(
      snapshot
        ? "A composição e os parâmetros abaixo correspondem aos valores efetivos registrados neste processamento. O nome é uma referência; valores incluídos nele não substituem as tabelas de parâmetros. Edições posteriores do cadastro de origem não alteram esta execução."
        : "Os parâmetros abaixo correspondem aos valores efetivos registrados neste processamento.",
    );
  if (isAnalysis(run)) {
    const selections = analysisSelections(run);
    if (!selections.length) paragraph("Nenhum parâmetro disponível.");
    for (const selection of selections) {
      const indicator = report.indicatorCatalog?.find(
        (item) => item.id === selection.indicator_id,
      );
      const source = isMinuteSource(selection.indicator_id)
        ? analysisCalculationSource(run, selection.key)
        : undefined;
      const outputs = analysisOutputs(run, selection, indicator);
      const hasDatasetSources = analysisSourceCharts.some((item) =>
        item.source.indicators.includes(
          `${selection.key} · ${selection.indicator_id}`,
        ),
      );
      table(
        `Parâmetros efetivos - ${indicator?.name ?? selection.indicator_id}`,
        ["Parâmetro", "Valor"],
        [
          ["Indicador (ID)", `${selection.indicator_id} | ${selection.key}`],
          ...(source ? [["Fonte de cálculo", source]] : []),
          ...Object.entries(selection.parameters)
            .filter(([key]) => !(hasDatasetSources && key === "snapshot_json"))
            .map(([key, value]) => [
              key === "universe_json" && hasDatasetSources
                ? "Ativos do universo"
                : analysisParameterLabel(key, indicator),
              analysisParameterText(key, value, indicator),
            ]),
          ...(outputs.length ? [["Séries exibidas", outputs.join(", ")]] : []),
        ],
        [80, contentWidth - 80],
      );
    }
    if (analysisSourceCharts.length) {
      table(
        "Fontes dos indicadores",
        ["Ativo", "Intervalo", "Uso no indicador", "Dataset e conteúdo"],
        analysisSourceCharts.map((item) => [
          item.dataset.symbol,
          item.dataset.interval,
          item.source.indicators.join("\n") +
            (item.primary ? "\nCandles principais reutilizados" : ""),
          `ID: ${item.dataset.id}\nHash: ${item.dataset.content_hash}`,
        ]),
        [26, 18, 70, contentWidth - 114],
      );
    }
  } else if (!snapshot) {
    table(
      "Parâmetros efetivos",
      ["Parâmetro", "Valor"],
      parameterRows(run.parameters, run.strategy_id),
      [80, contentWidth - 80],
    );
  } else {
    newPage();
    title("Composição e parâmetros preservados");
    paragraph(
      snapshot.kind === "custom"
        ? "A numeração e o recuo indicam a hierarquia dos grupos. Cada grupo mantém suas próprias regras de compra e venda."
        : "A estratégia base e os parâmetros abaixo pertencem à configuração preservada na execução.",
    );
    const renderDefinition = (
      definition: CombinationDefinition,
      path = "",
      depth = 0,
    ) => {
      const indent = Math.min(depth, 4) * 7;
      const heading = path
        ? `${path}. ${definition.kind === "custom" ? "Grupo" : "Configuração"}: ${definition.name}`
        : `Configuração principal: ${definition.name}`;
      const rows: string[][] = [["Tipo", kindLabel(definition)]];
      if (definition.kind === "custom") {
        rows.push(
          ["Regra de compra", ruleLabel(definition.buy_rule)],
          ["Regra de venda", ruleLabel(definition.sell_rule)],
          ["Quantidade de membros", String(definition.members.length)],
        );
      } else {
        rows.push(
          ["Estratégia base (ID)", definition.strategy_id ?? "Não informado"],
          ...parameterRows(definition.parameters, definition.strategy_id),
        );
      }
      table(
        heading,
        ["Campo / parâmetro", "Valor"],
        rows,
        [80 - indent, contentWidth - 80],
        indent,
      );
      if (definition.kind !== "custom") return;
      definition.members.forEach((member, index) => {
        const memberPath = path ? `${path}.${index + 1}` : String(index + 1);
        if (member.combination)
          renderDefinition(member.combination, memberPath, depth + 1);
        else {
          const memberIndent = Math.min(depth + 1, 4) * 7;
          table(
            `${memberPath}. Estratégia: ${member.strategy_id}`,
            ["Campo / parâmetro", "Valor"],
            [
              ["Identificador", member.strategy_id],
              ...parameterRows(member.parameters, member.strategy_id),
            ],
            [80 - memberIndent, contentWidth - 80],
            memberIndent,
          );
        }
      });
    };
    renderDefinition(snapshot);
  }

  if (showLatestPitchfork)
    paragraph(
      "Apresentação do pitchfork: somente o último garfo confirmado até o fim da janela selecionada ou do processamento. Linhas disponíveis a partir da confirmação de C; histórico calculado preservado.",
    );
  newPage();
  title(
    isAnalysis(run) ? "Candles da análise" : "Candles e operações executadas",
  );
  const originalIndicatorModel = analysis ?? backtest?.model;
  const indicatorModel = originalIndicatorModel
    ? prepareReportPanels(
        run,
        dataset,
        analysis ? chartIndicators : backtest!.points.filter(inChartWindow),
        chartCandles,
        originalIndicatorModel,
        report.volumeEnabled ?? false,
      )
    : undefined;
  if (indicatorModel) configurePdfSeries(indicatorModel, run);
  const scene = reportScene(
    chartCandles,
    chartIndicators,
    report.retrospectiveOverlays ? run : undefined,
    {
      latestPitchforkOnly: showLatestPitchfork,
    },
  );
  const hiddenSceneKeys = new Set(scene.hiddenKeys);
  const overlaySeries =
    indicatorModel?.panels
      .filter(isPdfPriceOverlay)
      .flatMap((panel) => panel.series)
      .filter((series) => !hiddenSceneKeys.has(series.key)) ?? [];
  const hasOverlays = overlaySeries.length > 0 || scene.shapes.length > 0;
  const combinedCharts = !!indicatorModel?.panels.some(
    (panel) =>
      !isPdfPriceOverlay(panel) &&
      (!hasOverlays || panel.pane === "volume_bars"),
  );
  const tradeMarkers = analysis
    ? []
    : preparePdfTradeMarkers(
        chartCandles,
        events,
        dataset.base_asset,
        session.fee_rate,
      );
  const bars = reportBars(chartCandles);
  const green = "#087f65";
  const red = "#bf3545";
  const left = margin + 24;
  const top = 47;
  const chartWidth = width - margin - left;
  // Give candles priority, including when a compact study shares their page.
  const chartHeight = combinedCharts
    ? chartPaneHeights.price * 0.16
    : hasOverlays
      ? isAnalysis(run)
        ? 80
        : 70
      : 96;
  const chartEnd = top + chartHeight;
  if (bars.length) {
    let min = Math.min(...bars.map((b) => b.low));
    let max = Math.max(...bars.map((b) => b.high));
    for (const series of overlaySeries) {
      if (series.min !== null) min = Math.min(min, Number(series.min));
      if (series.max !== null) max = Math.max(max, Number(series.max));
    }
    for (const shape of scene.shapes) {
      min = Math.min(min, shape.y1, shape.y2);
      max = Math.max(max, shape.y1, shape.y2);
    }
    const padding = (max - min || Math.abs(max) * 0.01 || 1) * 0.14;
    min -= padding;
    max += padding;
    const priceY = (value: number) =>
      top + chartHeight - ((value - min) / (max - min)) * chartHeight;
    const groupSize = Math.max(1, Math.ceil(chartCandles.length / 160));
    const firstIndex = scene.shapes.reduce(
      (min, s) => Math.min(min, s.x1, s.x2),
      0,
    );
    const lastIndex = scene.shapes.reduce(
      (max, s) => Math.max(max, s.x1, s.x2),
      chartCandles.length - 1,
    );
    const step =
      (chartWidth / bars.length) *
      (chartCandles.length === 1
        ? 1
        : (chartCandles.length - 1) / (lastIndex - firstIndex));
    const timeX = (index: number) =>
      left +
      (lastIndex === firstIndex
        ? 0.5
        : (index - firstIndex) / (lastIndex - firstIndex)) *
        chartWidth;
    const candleX = (index: number) =>
      timeX(index * groupSize + (bars[index].count - 1) / 2);
    for (let i = 0; i <= 4; i++) {
      const level = min + ((max - min) * i) / 4;
      const lineY = priceY(level);
      doc
        .setDrawColor("#dfe7eb")
        .setLineWidth(0.2)
        .line(left, lineY, left + chartWidth, lineY);
      text(
        level.toLocaleString("pt-BR", { maximumSignificantDigits: 7 }),
        margin,
        lineY + 1,
        8,
      );
    }
    const markers = new Map<
      number,
      Map<string, ReturnType<typeof preparePdfTradeMarkers>[number]>
    >();
    for (const marker of tradeMarkers) {
      const group = Math.floor(marker.index / groupSize);
      if (!markers.has(group)) markers.set(group, new Map());
      markers.get(group)!.set(`${marker.side}:${marker.color}`, marker);
    }
    drawPdfExecutionLines(doc, tradeMarkers, timeX, top, chartHeight);
    drawPdfScene(doc, scene, timeX, priceY, {
      left,
      top,
      width: chartWidth,
      height: chartHeight,
    });
    drawPdfThresholds(doc, overlaySeries, priceY, left, chartWidth, [min, max]);
    // Keep the candle bodies and wicks in the foreground.
    if (hasOverlays)
      drawPdfSeries(doc, overlaySeries, timeX, priceY, chartWidth, {
        subtle: true,
        connectWhitespace: true,
      });
    bars.forEach((bar, i) => {
      const x = candleX(i);
      const color = bar.close >= bar.open ? green : red;
      doc.setDrawColor(color).setFillColor(color).setLineWidth(0.28);
      doc.line(x, priceY(bar.high), x, priceY(bar.low));
      doc.rect(
        x - step * 0.34,
        Math.min(priceY(bar.open), priceY(bar.close)),
        step * 0.68,
        Math.max(0.25, Math.abs(priceY(bar.open) - priceY(bar.close))),
        "F",
      );
      const offsets = { BUY: 0, SELL: 0 };
      for (const marker of markers.get(i)?.values() ?? []) {
        const buy = marker.side === "BUY";
        const offset = offsets[marker.side];
        offsets[marker.side] += 2;
        const cy = buy
          ? priceY(bar.low) + 2 + offset
          : priceY(bar.high) - 2 - offset;
        const { halfWidth, height, strength } = PDF_TRADE_MARKER_STYLE;
        const base = cy + (buy ? height : -height);
        doc
          .setFillColor(pdfMutedColor(marker.color, strength))
          .triangle(
            timeX(marker.index),
            cy,
            timeX(marker.index) - halfWidth,
            base,
            timeX(marker.index) + halfWidth,
            base,
            "F",
          );
      }
    });
    [
      ...new Set([0, Math.floor((bars.length - 1) / 2), bars.length - 1]),
    ].forEach((index, i, indices) => {
      const label = utc(
        i === indices.length - 1 ? bars[index].to : bars[index].from,
      ).slice(0, 16);
      doc
        .setFontSize(8)
        .setTextColor("#182d3c")
        .text(label, candleX(index), top + chartHeight + 7, {
          align:
            i === 0 ? "left" : i === indices.length - 1 ? "right" : "center",
        });
    });
    text(
      `Preço (${dataset.quote_asset}) | Tempo (UTC)${hasOverlays ? " | Indicadores técnicos sobrepostos" : ""}${selectedTimeWindow ? " | Janela selecionada" : ""}`,
      left,
      41,
      9,
    );
    if (isAnalysis(run))
      text(
        "Análise independente: sem ordens ou resultados financeiros.",
        margin,
        chartEnd + (hasOverlays || combinedCharts ? 14 : 20),
        9,
      );
    else
      drawPdfTradeLegend(
        doc,
        chartEnd + (hasOverlays || combinedCharts ? 14 : 20),
      );
    text(
      `Visão ${selectedTimeWindow ? "da janela selecionada" : "do período completo"}: ${chartCandles.length} candles em ${bars.length} barras OHLC${bars.some((b) => b.count > 1) ? " agregadas" : ""}.`,
      margin,
      chartEnd + (hasOverlays || combinedCharts ? 21 : 27),
      9,
    );
  } else text("Nenhum candle disponível.", margin, 50);
  y = 180;
  if (indicatorModel) {
    const panelLayout = {
      ...(hasOverlays ? { overlayStatisticsY: chartEnd + 31 } : {}),
      ...(combinedCharts ? { firstPanelY: chartEnd + 29 } : {}),
    };
    drawAnalysisPdf(
      doc,
      indicatorModel,
      newPage,
      tradeMarkers,
      selectedTimeWindow
        ? { ...panelLayout, timeWindowClipped: true }
        : panelLayout,
    );
    y = bottom;
  }
  if (secondaryChart) {
    newPage();
    title(
      `Candles secundários - ${secondaryChart.dataset.interval} - Sinais de compra e venda`,
    );
    drawSecondaryPdf(doc, secondaryChart);
    y = bottom;
  }
  for (const source of analysisSourceCharts.filter(
    (item) => !item.primary && item.candles.length,
  )) {
    newPage();
    title(
      `Fonte do indicador - ${source.dataset.base_asset}/${source.dataset.quote_asset} | ${source.dataset.interval}`,
    );
    drawSecondaryPdf(doc, { ...source, signals: [], guides: [] }, "analysis");
    y = bottom;
  }
  if (scene.notes.length) {
    newPage();
    title("Apresentação dos indicadores");
    scene.notes.forEach(paragraph);
  }
  for (const selection of calendarSelections(run)) {
    const last = report.indicators?.at(-1);
    if (!last) continue;
    newPage();
    title(`Sazonalidade dos 12 meses - ${selection.key}`);
    paragraph(
      `Estatísticas dos meses UTC completos até ${utc(last.open_time_ms)} (abertura do candle). Valores conhecidos no fechamento, independentes do zoom do gráfico.`,
    );
    const values = calendarMonths.map((_, i) => {
      const key = `${selection.key}__${calendarOutput(i + 1, "mean_return_pct")}`;
      const raw = last.values[key];
      return Object.hasOwn(run.series_metadata ?? {}, key) && raw != null
        ? Number(raw)
        : null;
    });
    const limit = Math.max(
      1,
      ...values
        .filter((v): v is number => v !== null && Number.isFinite(v))
        .map(Math.abs),
    );
    const baseline = y + 12;
    doc
      .setDrawColor("#9bb3bf")
      .setLineWidth(0.2)
      .line(margin, baseline, width - margin, baseline);
    values.forEach((value, i) => {
      const x = margin + ((i + 0.5) * contentWidth) / 12;
      if (value !== null && Number.isFinite(value)) {
        const h = (Math.abs(value) / limit) * 10;
        doc
          .setFillColor(value >= 0 ? "#2bbf9c" : "#e86f88")
          .rect(
            x - 3,
            value >= 0 ? baseline - h : baseline,
            6,
            Math.max(0.05, h),
            "F",
          );
      }
      text(calendarMonths[i].slice(0, 3), x - 3, baseline + 15, 7);
    });
    y = baseline + 20;
    paragraph(
      "Retornos médios (%). Ausência de barra: sem dados. Estatística histórica, sem projeção de resultado.",
    );
    table(
      "Estatísticas mensais",
      ["Mês", "Retorno médio (%)", "Desvio amostral (%)", "Meses na amostra"],
      calendarMonths.map((month, i) => [
        month,
        ...calendarMetrics.map((metric) => {
          const key = `${selection.key}__${calendarOutput(i + 1, metric)}`;
          return Object.hasOwn(run.series_metadata ?? {}, key)
            ? (last.values[key] ?? "Sem amostra")
            : "Não selecionado";
        }),
      ]),
      [55, 67, 75, contentWidth - 197],
    );
  }
  if (chartEquity.length) {
    titleAtEquity();
  }
  function titleAtEquity() {
    newPage();
    title(`Evolução do patrimônio (${dataset.quote_asset})`);
    paragraph(
      `Valores da série patrimonial ${selectedTimeWindow ? "na janela selecionada" : "ao longo do período"}, incluindo a posição em aberto.`,
    );
    const points = [...chartEquity].sort(
      (a, b) => a.open_time_ms - b.open_time_ms,
    );
    const values = points.map((p) => Number(p.equity));
    const min = values.reduce((a, b) => Math.min(a, b), Infinity),
      max = values.reduce((a, b) => Math.max(a, b), -Infinity);
    const padding = (max - min || Math.abs(max) * 0.01 || 1) * 0.1;
    const lower = min - padding,
      upper = max + padding;
    const first = points[0].open_time_ms,
      span = points.at(-1)!.open_time_ms - first || 1;
    const plotTop = 58,
      plotHeight = chartPaneHeights.equity * 0.4;
    const priceY = (value: number) =>
      plotTop + plotHeight - ((value - lower) / (upper - lower)) * plotHeight;
    for (let i = 0; i <= 4; i++) {
      const level = lower + ((upper - lower) * i) / 4;
      const lineY = priceY(level);
      doc
        .setDrawColor("#dfe7eb")
        .setLineWidth(0.2)
        .line(left, lineY, left + chartWidth, lineY);
      text(
        level.toLocaleString("pt-BR", { maximumFractionDigits: 2 }),
        margin,
        lineY + 1,
        8,
      );
    }
    const candleTimes = [...chartCandles]
      .sort((a, b) => a.open_time_ms - b.open_time_ms)
      .map((candle) => candle.open_time_ms);
    drawPdfExecutionLines(
      doc,
      tradeMarkers,
      (index) => {
        const time = candleTimes[index];
        return time == null ||
          time < first ||
          time > points.at(-1)!.open_time_ms
          ? NaN
          : left + ((time - first) / span) * chartWidth;
      },
      plotTop,
      plotHeight,
    );
    doc.setDrawColor("#3167a3").setLineWidth(0.6);
    points.forEach((point, i) => {
      const x = left + ((point.open_time_ms - first) / span) * chartWidth;
      const py = priceY(Number(point.equity));
      if (i) {
        const previous = points[i - 1];
        doc.line(
          left + ((previous.open_time_ms - first) / span) * chartWidth,
          priceY(Number(previous.equity)),
          x,
          py,
        );
      } else if (points.length === 1) {
        doc.setFillColor("#3167a3").circle(x, py, 1, "F");
      }
    });
    [
      ...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]),
    ].forEach((index, i, indices) => {
      doc
        .setFontSize(8)
        .setTextColor("#182d3c")
        .text(
          utc(points[index].open_time_ms).slice(0, 16),
          left + ((points[index].open_time_ms - first) / span) * chartWidth,
          plotTop + plotHeight + 7,
          {
            align:
              i === 0 ? "left" : i === indices.length - 1 ? "right" : "center",
          },
        );
    });
    y = plotTop + plotHeight + 20;
    paragraph(
      `Mínimo: ${format(min)} ${dataset.quote_asset} | Máximo: ${format(max)} ${dataset.quote_asset} | Tempo em UTC`,
    );
  }

  if (events.length) {
    newPage();
    table(
      "Histórico de sinais e execuções",
      [
        "Candle / ocorrência (UTC)",
        "Tipo / lado / ativo",
        "Preço",
        "Quantidade",
        "Vínculo / motivo",
      ],
      [...events]
        .sort((a, b) => a.open_time_ms - b.open_time_ms || a.seq - b.seq)
        .map((event) => [
          `${utc(event.open_time_ms)}\n${utc(event.occurred_at_ms)}`,
          `${event.kind === "fill" ? "Execução" : event.kind === "signal" ? "Sinal" : "Sem execução"} / ${event.side === "BUY" ? "Compra" : "Venda"}${event.asset ? ` / ${event.asset}` : ""}`,
          format(event.price),
          format(event.quantity),
          eventDetails(event).join(" | ") || "-",
        ]),
      [57, 52, 40, 40, contentWidth - 189],
    );
  }
  if (backtest?.notes.length) {
    title("Apresentação das séries do backtest");
    for (const note of backtest.notes) {
      const lines: string[] = doc.splitTextToSize(note, contentWidth);
      for (const line of lines) {
        if (y > bottom - 5) newPage();
        text(line, margin, y);
        y += 5;
      }
      y += 3;
    }
  }
  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);
    doc
      .setDrawColor("#d7e1e6")
      .setLineWidth(0.2)
      .line(margin, height - 13, width - margin, height - 13);
    text(
      isAnalysis(run)
        ? `CandleLab v${version} | Análise de indicadores | Horários em UTC`
        : `CandleLab v${version} | Backtest histórico | Horários em UTC`,
      margin,
      height - 9,
      7.5,
    );
    doc.text(`${page} / ${pageCount}`, width - margin, height - 9, {
      align: "right",
    });
    text(`Emissão: ${issuedAt}`, margin, height - 4.5, 7);
    doc.text(`Processamento: ${run.id}`, width - margin, height - 4.5, {
      align: "right",
    });
  }
  return doc;
}

export function downloadRunPdf(report: RunReport) {
  buildRunPdf(report).save(
    `candlelab-processamento-${report.run.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.pdf`,
  );
}
