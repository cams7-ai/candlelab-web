import type { Summary } from "./types";
export const summaryLabels: Record<keyof Summary, string> = {
  initial_cash: "Caixa inicial",
  final_cash: "Caixa final",
  final_position_qty: "Quantidade em posição",
  final_position_value: "Valor da posição",
  initial_equity: "Patrimônio inicial",
  final_equity: "Patrimônio final",
  total_fees: "Taxas",
  realized_pnl: "P&L realizado",
  unrealized_pnl: "P&L não realizado",
  return_pct: "Retorno",
  buy_fills: "Compras executadas",
  sell_fills: "Vendas executadas",
  closed_trades: "Trades encerrados",
  win_rate_pct: "Acerto",
  max_drawdown_pct: "Drawdown máximo",
  max_drawdown_primary_pct: "Drawdown nos fechamentos principais",
};
export const summaryOrder: (keyof Summary)[] = [
  "final_equity",
  "return_pct",
  "total_fees",
  "realized_pnl",
  "unrealized_pnl",
  "max_drawdown_pct",
  "max_drawdown_primary_pct",
  "final_cash",
  "final_position_qty",
  "final_position_value",
  "buy_fills",
  "sell_fills",
  "closed_trades",
  "win_rate_pct",
  "initial_cash",
  "initial_equity",
];

export function financialSummaryOrder(summary: Summary) {
  return summaryOrder.filter(
    (key) => key !== "max_drawdown_primary_pct" || summary[key] != null,
  );
}
export function summaryLabel(key: keyof Summary, interval?: string) {
  return key === "max_drawdown_pct" && interval
    ? `Drawdown máximo (fechamentos de ${interval})`
    : summaryLabels[key];
}
