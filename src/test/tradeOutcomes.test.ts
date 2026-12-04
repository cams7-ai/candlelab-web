import { expect, it } from "vitest";
import type { TradeEvent } from "../types";
import { saleAccounting, saleOutcomes } from "../tradeOutcomes";

function fill(
  seq: number,
  side: "BUY" | "SELL",
  price: string,
  quantity = "1",
  extra: Partial<TradeEvent> = {},
): TradeEvent {
  return {
    id: String(seq),
    seq,
    kind: "fill",
    side,
    price,
    quantity,
    fee: "0",
    open_time_ms: seq * 1000,
    occurred_at_ms: seq * 1000,
    ...extra,
  };
}

it("classifica o lucro líquido com taxas de entrada e saída e reinicia o custo entre operações", () => {
  const outcomes = saleOutcomes([
    fill(1, "BUY", "100", "1", { fee: "1" }),
    fill(2, "SELL", "100.5", "1", { fee: "1" }),
    fill(3, "BUY", "100", "1", { fee: "1" }),
    fill(4, "SELL", "110", "1", { fee: "1.1" }),
    fill(5, "BUY", "100", "1", { fee: "1" }),
    fill(6, "SELL", "102", "1", { fee: "1" }),
  ]);
  expect([...outcomes]).toEqual([
    ["2", "loss"],
    ["4", "profit"],
    ["6", "flat"],
  ]);
});

it("usa custo médio proporcional em compras múltiplas e vendas parciais, pela sequência real", () => {
  const events = [
    fill(1, "BUY", "100", "1", { fee: "1" }),
    fill(2, "BUY", "200", "1", { fee: "2" }),
    fill(3, "SELL", "160", "0.5", { fee: "0.8" }),
    fill(4, "SELL", "150", "1.5", { fee: "2.25" }),
  ];
  expect([...saleOutcomes(events.slice().reverse())]).toEqual([
    ["3", "profit"],
    ["4", "loss"],
  ]);
  expect(events.map((event) => event.seq)).toEqual([1, 2, 3, 4]);
});

it("preserva empate e diferenças menores que a precisão de Number", () => {
  expect(
    saleOutcomes([
      fill(1, "BUY", "999999999999.000000000001"),
      fill(2, "SELL", "999999999999.000000000002"),
    ]).get("2"),
  ).toBe("profit");
  expect(
    saleOutcomes([
      fill(1, "BUY", "0.1", "0.2", { fee: "0.00001" }),
      fill(2, "SELL", "0.1001", "0.2", { fee: "0.00001" }),
    ]).get("2"),
  ).toBe("flat");
});

it("prioriza as taxas informadas e usa a taxa da sessão apenas quando necessário", () => {
  expect(
    saleOutcomes(
      [
        fill(1, "BUY", "100", "1", { fee: null }),
        fill(2, "SELL", "101", "1", { fee: undefined }),
      ],
      "0.01",
    ).get("2"),
  ).toBe("loss");
  expect(
    saleOutcomes([fill(1, "BUY", "100"), fill(2, "SELL", "101")], "0.01").get(
      "2",
    ),
  ).toBe("profit");
});

it("não atribui lucro sem custo ou taxa conhecidos e recupera o custo após fechamento completo", () => {
  const outcomes = saleOutcomes([
    fill(1, "BUY", "100", "1", { fee: undefined }),
    fill(2, "SELL", "110"),
    fill(3, "BUY", "100"),
    fill(4, "SELL", "110"),
  ]);
  expect(outcomes.get("2")).toBe("unknown");
  expect(outcomes.get("4")).toBe("profit");
  expect(saleOutcomes([fill(1, "SELL", "110")]).get("1")).toBe("unknown");
  expect(
    saleOutcomes([fill(1, "BUY", "100"), fill(2, "SELL", "110", "2")]).get("2"),
  ).toBe("unknown");
});

it("separa os ativos e ignora sinais e eventos sem execução", () => {
  const outcomes = saleOutcomes([
    fill(1, "BUY", "100", "1", { asset: "BTC" }),
    fill(2, "BUY", "1000", "1", { asset: "ETH" }),
    fill(3, "SELL", "5", "1", { kind: "signal", asset: "BTC" }),
    fill(4, "SELL", "5", "1", { kind: "skipped", asset: "BTC" }),
    fill(5, "SELL", "110", "1", { asset: "BTC" }),
    fill(6, "SELL", "900", "1", { asset: "ETH" }),
  ]);
  expect([...outcomes]).toEqual([
    ["5", "profit"],
    ["6", "loss"],
  ]);
});

const runFills = [
  ["BUY", "58672.06", "0.170268"],
  ["SELL", "60070.91", "0.170268"],
  ["BUY", "59668.03", "0.171075"],
  ["SELL", "60773.55", "0.171075"],
  ["BUY", "61464.36", "0.168815"],
  ["SELL", "61139.35", "0.168815"],
  ["BUY", "61941.39", "0.166296"],
  ["SELL", "61257.22", "0.166296"],
].map(([side, price, quantity], index) =>
  fill(index + 1, side as "BUY" | "SELL", price, quantity, { fee: undefined }),
);

it("reconstrói o processamento com taxas, caixa residual e patrimônio sem acumular arredondamentos", () => {
  const sales = saleAccounting([...runFills].reverse(), "0.001", "10000");
  expect(
    [...sales.values()].map(({ netPnl, equityAfter }) => [netPnl, equityAfter]),
  ).toEqual([
    ["217.96126378404", "10217.96126378404"],
    ["168.5222907015", "10386.48355448554"],
    ["-75.56390845365", "10310.91964603189"],
    ["-134.26217036856", "10176.65747566333"],
  ]);
  expect(sales.get("2")).toMatchObject({
    entryCost: "9999.96428639208",
    netProceeds: "10217.92555017612",
    cashAfter: "10217.96126378404",
  });
});

it("mostra P&L em vendas parciais e patrimônio somente após encerrar todos os ativos", () => {
  const sales = saleAccounting(
    [
      fill(1, "BUY", "100", "2", { asset: "BTC" }),
      fill(2, "BUY", "100", "1", { asset: "ETH" }),
      fill(3, "SELL", "110", "1", { asset: "BTC" }),
      fill(4, "SELL", "120", "1", { asset: "BTC" }),
      fill(5, "SELL", "90", "1", { asset: "ETH" }),
    ],
    undefined,
    "1000",
  );
  expect(sales.get("3")).toMatchObject({
    netPnl: "10",
    cashAfter: "810",
    equityAfter: null,
  });
  expect(sales.get("4")).toMatchObject({
    netPnl: "20",
    cashAfter: "930",
    equityAfter: null,
  });
  expect(sales.get("5")).toMatchObject({
    netPnl: "-10",
    cashAfter: "1020",
    equityAfter: "1020",
  });
});

it("preserva valores indisponíveis sem inferir caixa inicial, taxas ou custo de entrada", () => {
  expect(saleAccounting(runFills, "0.001").get("2")).toMatchObject({
    netPnl: "217.96126378404",
    cashAfter: null,
    equityAfter: null,
  });
  expect(saleAccounting(runFills, undefined, "10000").get("2")).toMatchObject({
    netPnl: null,
    cashAfter: null,
    equityAfter: null,
  });
  expect(
    saleAccounting([fill(1, "SELL", "100")], undefined, "10000").get("1"),
  ).toMatchObject({
    netPnl: null,
    equityAfter: null,
  });
});
