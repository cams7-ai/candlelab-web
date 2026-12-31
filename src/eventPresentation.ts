import type { TradeEvent } from "./types";
import { format, utc } from "./utils";

const stopReasons: Record<string, string> = {
  RISK_EXIT_REPLACED:
    "Saída pendente substituída por uma saída de maior prioridade antes da abertura de execução.",
  PENDING_PRIMARY_ORDER:
    "Já existe uma ordem pendente para a próxima abertura principal.",
  SIGNAL_CANCELLED_BY_OPPOSITE:
    "Intenção cancelada por sinal contrário antes da abertura de execução.",
  PENDING_SECONDARY_ORDER:
    "Já existe uma ordem pendente para a próxima abertura secundária.",
  NO_FUTURE_SECONDARY_OPEN:
    "Não há abertura secundária posterior para executar a ordem.",
  SECONDARY_OPEN_TRIGGER_NOT_MET:
    "Gatilho não alcançado na abertura secundária; ordem expirada.",
  SECONDARY_OPEN_LIMIT_NOT_MET:
    "Preço limite não atendido na abertura secundária; ordem expirada.",
  END_OF_SECONDARY_EXECUTION_WINDOW:
    "Entrada cancelada para liquidar na última abertura secundária.",
  NO_FUTURE_PRIMARY_OPEN:
    "Não há abertura principal posterior para executar a ordem.",
  PRIMARY_OPEN_TRIGGER_NOT_MET:
    "Gatilho não alcançado na abertura principal; ordem expirada.",
  PRIMARY_OPEN_LIMIT_NOT_MET:
    "Preço limite não atendido na abertura principal; ordem expirada.",
  END_OF_EXECUTION_WINDOW:
    "Entrada cancelada para liquidar na última abertura principal.",
  DAILY_LOSS_EXIT: "Saída pelo limite de perda diária.",
  DAILY_LOSS_BLOCK: "Novas entradas bloqueadas pelo limite de perda diária.",
  DAILY_FILL_LIMIT: "Limite diário de execuções alcançado.",
  MAX_POSITION_ENTRIES: "Limite de entradas na posição alcançado.",
  PROTECTION_REPLACED: "Proteção substituída por um novo nível.",
  POSITION_CLOSED: "Proteção cancelada após encerramento da posição.",
  ADVERSE_STOP_ON_ENTRY_BAR:
    "Stop adverso alcançado no candle de entrada; alvo favorável disponível a partir do próximo candle.",
  PROTECTIVE_STOP_GAP:
    "Stop executado na abertura após ultrapassagem do gatilho.",
  PROTECTIVE_STOP: "Saída pelo stop de proteção.",
  STOP_AND_TARGET_STOP_FIRST:
    "Stop e alvo alcançados no mesmo candle; prioridade conservadora para o stop.",
  PROTECTION_ARMED: "Proteção ativada.",
  POSITION_CLOSED_BY_RISK: "Ordem cancelada após saída de risco.",
  MARKET_ORDER_EXPIRED: "A próxima abertura prevista não está disponível.",
  MARKET_ENTRY: "Entrada a mercado.",
  SIGNAL_EXIT: "Saída pelo sinal da estratégia.",
  TAKE_PROFIT: "Saída pelo alvo de lucro.",
  END_LIQUIDATION: "Liquidação final, conforme configuração.",
  END_OF_DATASET: "Liquidação no fechamento final, conforme configuração.",
  STOP_NOT_TOUCHED: "Gatilho stop não alcançado nesta barra.",
  STOP_ORDER_EXPIRED:
    "Ordem stop expirada: a próxima barra prevista não está disponível.",
  AMBIGUOUS_STOP_BAR:
    "Os dois gatilhos foram alcançados; compra ignorada por ambiguidade intrabar.",
  NO_FUTURE_BAR: "Não há barra posterior para executar a ordem.",
};

/** Shared by the session history and PDF, including intrabar uncertainty. */
export function eventDetails(event: TradeEvent): string[] {
  const parts = [
    event.signal_id,
    event.reason === "END_LIQUIDATION" && event.time_resolution === "CLOSE"
      ? "Liquidação no fechamento final, conforme configuração."
      : event.reason
        ? (stopReasons[event.reason] ?? event.reason)
        : undefined,
  ].filter((part): part is string => Boolean(part));
  if (event.order_type === "STOP_NEXT_BAR@1") {
    parts.push(
      event.trigger_price
        ? `Ordem stop: gatilho ${format(event.trigger_price)}.`
        : "Ordem stop.",
    );
    if (event.opposing_trigger_price)
      parts.push(`Gatilho oposto ${format(event.opposing_trigger_price)}.`);
    if (event.valid_open_time_ms != null)
      parts.push(`Válida para ${utc(event.valid_open_time_ms)}.`);
  }
  if (event.order_type && event.order_type !== "STOP_NEXT_BAR@1") {
    const labels = {
      "REPORT_MARKET_RISK@1": "Ordem a mercado com controle de risco",
      "PROTECTIVE_STOP@1": "Stop de proteção",
      "TAKE_PROFIT@1": "Alvo de lucro",
      MARKET: "Ordem a mercado",
      MARKET_CLOSE: "Ordem a mercado no fechamento final",
      STOP: "Ordem stop",
      LIMIT: "Ordem limitada",
      PROTECTIVE_STOP: "Stop de proteção",
      TAKE_PROFIT: "Alvo de lucro",
    };
    parts.push(
      `${labels[event.order_type]}${event.trigger_price ? `: gatilho ${format(event.trigger_price)}` : ""}.`,
    );
    if (event.valid_open_time_ms != null)
      parts.push(`Disponível a partir de ${utc(event.valid_open_time_ms)}.`);
  }
  if (event.time_resolution === "CLOSE") parts.push("Execução no fechamento.");
  else if (event.time_resolution === "INTRABAR_UNKNOWN")
    parts.push(
      "Execução durante o candle; horário exato indisponível. O horário exibido indica a confirmação no fechamento.",
    );
  else if (event.time_resolution === "OPEN")
    parts.push("Execução na abertura.");
  if (event.time_resolution === "BAR")
    parts.push("Resolução de execução: candle do conjunto de dados.");
  else if (event.time_resolution === "1m")
    parts.push("Resolução de execução: candles de 1 minuto.");
  if (event.execution_bar_open_time_ms != null)
    parts.push(`Candle de execução: ${utc(event.execution_bar_open_time_ms)}.`);
  return parts;
}
