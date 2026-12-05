import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { CandleAcquisitionForm } from "../components/CandleAcquisitionForm";
import { estimateAcquisitionCandles } from "../acquisitionLimits";
import { apiBase } from "../api";
import { dataset } from "../mocks/fixtures";
import { server } from "./setup";

const preset = {
  symbol: "BTCUSDT",
  interval: "1m",
  start: "2026-06-10T00:00:00",
  end: "2026-11-23T23:59:00",
};
function catalog(max: number) {
  server.use(
    http.get(apiBase + "/instruments", () =>
      HttpResponse.json({
        items: [
          {
            symbol: "BTCUSDT",
            base_asset: "BTC",
            quote_asset: "USDT",
            intervals: ["1m", "5m", "1h"],
          },
        ],
        acquisition_limits: {
          max_candles: max,
          max_per_request: 1000,
          interval_ms: { "1m": 60000, "5m": 300000, "1h": 3600000 },
        },
      }),
    ),
  );
}

it("conta as aberturas UTC inclusivas e ignora candles ainda abertos", () => {
  expect(
    estimateAcquisitionCandles(
      preset.start,
      preset.end,
      60000,
      Date.UTC(2026, 11, 5),
    ),
  ).toBe(240480);
  expect(
    estimateAcquisitionCandles(
      "2026-01-01T00:00:39",
      "2026-01-01T01:00:00",
      300000,
      Date.UTC(2026, 0, 1, 0, 15),
    ),
  ).toBe(2);
  expect(
    estimateAcquisitionCandles(
      "2026-01-01T00:00:00",
      "2026-01-01T00:00:00",
      60000,
      Date.UTC(2026, 0, 2),
    ),
  ).toBe(1);
  expect(estimateAcquisitionCandles("", preset.end, 60000)).toBeUndefined();
});

it("bloqueia o período excedido antes de enviar qualquer busca e informa o limite real da API", async () => {
  catalog(100000);
  const acquire = vi.fn();
  server.use(
    http.post(apiBase + "/datasets/binance", () => {
      acquire();
      return HttpResponse.json(dataset);
    }),
  );
  render(
    <CandleAcquisitionForm
      mode="binance"
      preset={preset}
      onComplete={vi.fn()}
    />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("240.480");
  expect(screen.getByRole("alert")).toHaveTextContent("100.000");
  const button = screen.getByRole("button", { name: "Buscar candles" });
  expect(button).toBeDisabled();
  // The submit guard also protects keyboard/programmatic submission.
  fireEvent.submit(button.closest("form")!);
  await waitFor(() =>
    expect(button.closest("form")).toHaveAttribute("aria-busy", "false"),
  );
  expect(acquire).not.toHaveBeenCalled();
});

it("permite a cobertura de 240.480 candles com limite de 300.000 e mantém paginação separada", async () => {
  catalog(300000);
  render(
    <CandleAcquisitionForm
      mode="binance"
      preset={preset}
      onComplete={vi.fn()}
    />,
  );
  await screen.findByLabelText("Símbolo *");
  expect(screen.getByRole("status")).toHaveTextContent(
    "Estimativa: 240.480 candles · Limite total: 300.000",
  );
  expect(screen.getByRole("button", { name: "Buscar candles" })).toBeEnabled();
  expect(screen.getByLabelText("Limite por requisição")).toHaveAttribute(
    "max",
    "1000",
  );
});

it("permite reutilizar uma fonte acima do limite de download e bloqueia uma nova busca", async () => {
  catalog(100000);
  const source = {
    ...dataset,
    interval: "1m",
    first_open_time_ms: Date.parse(preset.start + "Z"),
    last_open_time_ms: Date.parse(preset.end + "Z"),
  };
  const done = vi.fn();
  render(
    <CandleAcquisitionForm
      mode="binance"
      preset={preset}
      existingDatasets={[source]}
      onComplete={done}
    />,
  );
  await screen.findByLabelText("Símbolo *");
  await userEvent.click(screen.getByRole("button", { name: "Buscar candles" }));
  expect(
    screen.getByRole("button", { name: "Buscar novamente na Binance" }),
  ).toBeDisabled();
  await userEvent.click(
    screen.getByRole("button", { name: "Usar fonte existente" }),
  );
  expect(done).toHaveBeenCalledWith(source, true);
});
