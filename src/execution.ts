/** Serializable execution contract, independent of UI and HTTP transport. */
export interface ExecutionProfile {
  contract: "UNIFORM_SPOT@1";
  slippage_bps: string;
  min_notional: string;
  allocation_pct: string;
  stop_loss_pct: string;
  take_profit_pct: string;
  end_policy: "keep_open" | "liquidate";
  intrabar_dataset_id?: string;
}
export const defaultExecution: ExecutionProfile = {
  contract: "UNIFORM_SPOT@1",
  slippage_bps: "5",
  min_notional: "5",
  allocation_pct: "95",
  stop_loss_pct: "0",
  take_profit_pct: "0",
  end_policy: "liquidate",
};
