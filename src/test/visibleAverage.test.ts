import { expect, it } from "vitest";
import { visibleAverageIndex } from "../visibleAverage";
import { candles } from "../mocks/fixtures";
import reference from "./fixtures/visible_average_reference.json";
const rows = (...closes: string[]) =>
  closes.map((close, i) => ({ ...candles[0], close, open_time_ms: 60000 * i }));
it("confronta a média das 240 barras com o anexo histórico independente", () => {
  const data = reference.candles.map((r) => ({
    ...candles[0],
    open_time_ms: Number(r[0]),
    close: String(r[4]),
  }));
  const result = visibleAverageIndex(data)(data.length - 240, data.length - 1)!;
  expect(result).toMatchObject({
    count: 240,
    first: reference.first,
    last: reference.last,
  });
  expect(Math.abs(Number(result.mean) - reference.mean)).toBeLessThan(1e-8);
});
it("soma decimais exatamente e arredonda metade para par somente na média visual", () => {
  expect(visibleAverageIndex(rows("0.1", "0.2"))(0, 1)?.mean).toBe("0.15");
  expect(
    visibleAverageIndex(rows("0.000000000001", "0.000000000002"))(0, 1)?.mean,
  ).toBe("0.000000000002");
  expect(
    visibleAverageIndex(rows("0.000000000002", "0.000000000003"))(0, 1)?.mean,
  ).toBe("0.000000000002");
  expect(
    visibleAverageIndex(rows("999999999999.999999999999", "1000000000000"))(
      0,
      1,
    )?.mean,
  ).toBe("1000000000000");
});
it("usa centros visíveis inclusivos, limita a amostra e ignora pequenas imprecisões de coordenadas", () => {
  const query = visibleAverageIndex(rows("1", "2", "3", "4", "5"));
  expect(query(-10, 10)).toMatchObject({ count: 5, mean: "3" });
  expect(query(1.2, 3.8)).toMatchObject({
    count: 2,
    mean: "3.5",
    first: 120000,
    last: 180000,
  });
  expect(query(1 + 1e-10, 3 - 1e-10)).toMatchObject({ count: 3, mean: "3" });
  expect(query(2, 2)).toMatchObject({ count: 1, mean: "3" });
});
it.each([
  [10, 20],
  [3, 2],
  [NaN, 2],
  [0, Infinity],
  [-10, -2],
  [0.2, 0.8],
])(
  "deixa a média indisponível sem centros válidos entre %s e %s",
  (from, to) => {
    expect(visibleAverageIndex(rows("1", "2", "3"))(from, to)).toBeNull();
  },
);
it("trata fonte vazia, preços inválidos e timestamps fora de ordem sem publicar média falsa", () => {
  expect(visibleAverageIndex([])(0, 10)).toBeNull();
  for (const close of [
    "0",
    "-1",
    "1e3",
    "NaN",
    "0.0000000000001",
    "1000000000000.000000000001",
  ])
    expect(visibleAverageIndex(rows("1", close))(0, 1)).toBeNull();
  expect(visibleAverageIndex([...rows("1"), ...rows("2")])(0, 1)).toBeNull();
});
it("não altera os candles e permite recalcular janelas sem acumular resultados antigos", () => {
  const source = rows("1", "2", "3", "4"),
    before = JSON.stringify(source),
    query = visibleAverageIndex(source);
  expect(query(0, 1)?.mean).toBe("1.5");
  expect(query(2, 3)?.mean).toBe("3.5");
  expect(query(0, 3)?.mean).toBe("2.5");
  expect(JSON.stringify(source)).toBe(before);
});
