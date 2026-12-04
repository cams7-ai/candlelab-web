import type { TradeEvent } from "./types";

export type SaleOutcome = "profit" | "loss" | "flat" | "unknown";
export const tradeColors = {
  buy: "#94a3b8",
  profit: "#13dfbe",
  loss: "#ff626e",
  flat: "#94a3b8",
  unknown: "#94a3b8",
};

// Exact rational arithmetic keeps break-even trades neutral, even for tiny fees.
type Amount = { n: bigint; d: bigint };
const zero: Amount = { n: 0n, d: 1n };
function amount(n: bigint, d: bigint): Amount {
  let a = n < 0n ? -n : n,
    b = d;
  while (b) [a, b] = [b, a % b];
  return { n: n / a, d: d / a };
}
function parse(value: string | null | undefined): Amount | null {
  if (value == null || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const [integer, fraction = ""] = value.split(".");
  return amount(BigInt(integer + fraction), 10n ** BigInt(fraction.length));
}
const add = (a: Amount, b: Amount) => amount(a.n * b.d + b.n * a.d, a.d * b.d);
const subtract = (a: Amount, b: Amount) =>
  amount(a.n * b.d - b.n * a.d, a.d * b.d);
const multiply = (a: Amount, b: Amount) => amount(a.n * b.n, a.d * b.d);
const divide = (a: Amount, b: Amount) => amount(a.n * b.d, a.d * b.n);

/** Format derived values to at most 12 decimal places, using half-even rounding. */
function decimal(value: Amount): string {
  const scale = 10n ** 12n;
  const absolute = value.n < 0n ? -value.n : value.n;
  let rounded = (absolute * scale) / value.d;
  const remainder = (absolute * scale) % value.d;
  if (
    remainder * 2n > value.d ||
    (remainder * 2n === value.d && rounded % 2n !== 0n)
  )
    rounded++;
  const digits = rounded.toString().padStart(13, "0");
  const fraction = digits.slice(-12).replace(/0+$/, "");
  return `${value.n < 0n && rounded !== 0n ? "-" : ""}${digits.slice(0, -12)}${fraction ? `.${fraction}` : ""}`;
}

export interface SaleAccounting {
  outcome: SaleOutcome;
  netPnl: string | null;
  entryCost: string | null;
  netProceeds: string | null;
  cashAfter: string | null;
  equityAfter: string | null;
}

/** Reconstruct the spot position's weighted cost, including entry and exit fees.
 * Compute before filtering visible layers so hidden buys still fund sale costs.
 */
export function saleAccounting(
  events: TradeEvent[],
  feeRate?: string,
  initialCash?: string,
) {
  const outcomes = new Map<string, SaleAccounting>();
  let cash = parse(initialCash);
  const accounts = new Map<
    string,
    { quantity: Amount | null; cost: Amount | null }
  >();
  const parsedRate = parse(feeRate);
  const rate = parsedRate && parsedRate.n < parsedRate.d ? parsedRate : null;
  const fills = events
    .filter((event) => event.kind === "fill")
    .sort((a, b) => a.seq - b.seq || a.occurred_at_ms - b.occurred_at_ms);
  for (const event of fills) {
    const asset = event.asset ?? "primary";
    const account = accounts.get(asset) ?? { quantity: zero, cost: zero };
    accounts.set(asset, account);
    const quantity = parse(event.quantity);
    const price = parse(event.price);
    const gross =
      event.gross != null
        ? parse(event.gross)
        : quantity && price
          ? multiply(quantity, price)
          : null;
    const fee =
      event.fee != null
        ? parse(event.fee)
        : gross && rate
          ? multiply(gross, rate)
          : null;
    cash =
      cash && gross && gross.n > 0n && fee
        ? event.side === "BUY"
          ? subtract(cash, add(gross, fee))
          : add(cash, subtract(gross, fee))
        : null;
    const sale: SaleAccounting = {
      outcome: "unknown",
      netPnl: null,
      entryCost: null,
      netProceeds: gross && fee ? decimal(subtract(gross, fee)) : null,
      cashAfter: cash ? decimal(cash) : null,
      equityAfter: null,
    };
    if (event.side === "SELL") outcomes.set(event.id, sale);
    if (!quantity || quantity.n === 0n || !account.quantity) {
      account.quantity = account.cost = null;
      continue;
    }
    if (event.side === "BUY") {
      account.quantity = add(account.quantity, quantity);
      account.cost =
        account.cost && gross && gross.n > 0n && fee
          ? add(account.cost, add(gross, fee))
          : null;
      continue;
    }
    if (
      subtract(account.quantity, quantity).n < 0n ||
      account.quantity.n === 0n
    ) {
      account.quantity = account.cost = null;
      continue;
    }
    const soldCost = account.cost
      ? multiply(account.cost, divide(quantity, account.quantity))
      : null;
    if (soldCost && gross && gross.n > 0n && fee) {
      const net = subtract(subtract(gross, fee), soldCost);
      sale.outcome = net.n > 0n ? "profit" : net.n < 0n ? "loss" : "flat";
      sale.netPnl = decimal(net);
      sale.entryCost = decimal(soldCost);
    }
    account.quantity = subtract(account.quantity, quantity);
    account.cost =
      account.quantity.n === 0n
        ? zero
        : account.cost && soldCost
          ? subtract(account.cost, soldCost)
          : null;
    if (
      cash &&
      [...accounts.values()].every((position) => position.quantity?.n === 0n)
    ) {
      sale.equityAfter = decimal(cash);
    }
  }
  return outcomes;
}

export function saleOutcomes(events: TradeEvent[], feeRate?: string) {
  return new Map(
    [...saleAccounting(events, feeRate)].map(([id, sale]) => [
      id,
      sale.outcome,
    ]),
  );
}
