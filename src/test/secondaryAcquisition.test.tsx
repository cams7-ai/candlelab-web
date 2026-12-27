import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { CandleAcquisitionForm } from "../components/CandleAcquisitionForm";
import { NewCandles } from "../components/Acquisition";
import { apiBase } from "../api";
import { utc } from "../utils";
import { dataset } from "../mocks/fixtures";
import { server } from "./setup";

it("keeps the main source on auxiliary failure and retries only the auxiliary with effective bounds", async () => {
  const calls: Record<string, unknown>[] = [];
  let fail = true;
  const main = {
    ...dataset,
    id: "main",
    interval: "5m",
    first_open_time_ms: 1787097600000,
    last_open_time_ms: 1787097900000,
    candle_count: 2,
  };
  server.use(
    http.post(apiBase + "/datasets/binance", async ({ request }) => {
      const input = (await request.json()) as Record<string, unknown>;
      calls.push(input);
      return input.interval === "5m"
        ? HttpResponse.json(main)
        : fail
          ? HttpResponse.json(
              {
                error: {
                  code: "UPSTREAM",
                  message: "Falha Binance",
                  details: [],
                },
              },
              { status: 502 },
            )
          : HttpResponse.json({ ...main, id: "aux", interval: "1m" });
    }),
    http.post(apiBase + "/datasets/main/visual-sources", () =>
      HttpResponse.json({ ...main, id: "aux", interval: "1m" }),
    ),
  );
  const complete = vi.fn();
  render(
    <CandleAcquisitionForm
      mode="binance"
      allowSecondary
      onComplete={complete}
    />,
  );
  const enabled = await screen.findByRole("checkbox", {
    name: "Carregar candles para o gráfico secundário",
  });
  expect(enabled).not.toBeChecked();
  expect(
    screen.queryByLabelText("Intervalo dos candles auxiliares"),
  ).not.toBeInTheDocument();
  await userEvent.click(enabled);
  await userEvent.click(screen.getByRole("button", { name: "Buscar candles" }));
  await screen.findByText(/Falha parcial/);
  expect(complete).toHaveBeenCalledWith(main, false, undefined, true);
  expect(calls[1]).toMatchObject({
    interval: "1m",
    startTime: "2026-08-19T00:00:00Z",
    endTime: "2026-08-19T00:09:00Z",
  });
  fail = false;
  await userEvent.click(
    screen.getByRole("button", { name: "Tentar novamente somente o auxiliar" }),
  );
  await screen.findByText(/Vínculo visual salvo/);
  expect(calls.map((c) => c.interval)).toEqual(["5m", "1m", "1m"]);
  expect(complete).toHaveBeenLastCalledWith(
    main,
    true,
    "aux",
    false,
    expect.objectContaining({ id: "aux", interval: "1m" }),
  );
});

it("imports independent JSON files in the same flow and preserves the shared asset", async () => {
  const calls: { symbol: unknown; interval: unknown; filename: string }[] = [];
  const main = { ...dataset, id: "main-json" };
  server.use(
    http.post(apiBase + "/datasets", async ({ request }) => {
      const body = await request.formData();
      calls.push({
        symbol: body.get("symbol"),
        interval: body.get("interval"),
        filename: (body.get("file") as File).name,
      });
      return HttpResponse.json(
        body.get("interval") === "5m"
          ? main
          : { ...main, id: "aux-json", interval: "1m" },
      );
    }),
    http.post(apiBase + "/datasets/main-json/visual-sources", () =>
      HttpResponse.json({ ...main, id: "aux-json", interval: "1m" }),
    ),
  );
  const complete = vi.fn();
  render(
    <CandleAcquisitionForm mode="json" allowSecondary onComplete={complete} />,
  );
  await userEvent.click(
    await screen.findByRole("checkbox", {
      name: "Carregar candles para o gráfico secundário",
    }),
  );
  await userEvent.upload(
    screen.getByLabelText(/^Arquivo JSON \*/i),
    new File(["[]"], "main.json", { type: "application/json" }),
  );
  await userEvent.upload(
    screen.getByLabelText("Arquivo JSON auxiliar *"),
    new File(["[]"], "aux.json", { type: "application/json" }),
  );
  fireEvent.submit(
    screen.getByRole("button", { name: "Importar candles" }).closest("form")!,
  );
  await waitFor(() =>
    expect(complete).toHaveBeenLastCalledWith(
      main,
      false,
      "aux-json",
      false,
      expect.objectContaining({ id: "aux-json", interval: "1m" }),
    ),
  );
  expect(calls).toEqual([
    { symbol: "BTCUSDT", interval: "5m", filename: "main.json" },
    { symbol: "BTCUSDT", interval: "1m", filename: "aux.json" },
  ]);
});

it("marks the auxiliary as pending again after editing a successful JSON selection", async () => {
  const main = { ...dataset, id: "main-edit" };
  server.use(
    http.post(apiBase + "/datasets", async ({ request }) => {
      const body = await request.formData();
      return HttpResponse.json(
        body.get("interval") === "5m"
          ? main
          : { ...main, id: "aux-edit", interval: "1m" },
      );
    }),
    http.post(apiBase + "/datasets/main-edit/visual-sources", () =>
      HttpResponse.json({ ...main, id: "aux-edit", interval: "1m" }),
    ),
  );
  const complete = vi.fn();
  render(
    <CandleAcquisitionForm mode="json" allowSecondary onComplete={complete} />,
  );
  await userEvent.click(
    await screen.findByRole("checkbox", {
      name: "Carregar candles para o gráfico secundário",
    }),
  );
  await userEvent.upload(
    screen.getByLabelText(/^Arquivo JSON \*/i),
    new File(["[]"], "main.json", { type: "application/json" }),
  );
  const auxiliary = screen.getByLabelText("Arquivo JSON auxiliar *");
  await userEvent.upload(
    auxiliary,
    new File(["[]"], "aux.json", { type: "application/json" }),
  );
  fireEvent.submit(
    screen.getByRole("button", { name: "Importar candles" }).closest("form")!,
  );
  await screen.findByText(/Vínculo visual salvo/);
  await userEvent.upload(
    auxiliary,
    new File(["[]"], "corrected.json", { type: "application/json" }),
  );
  expect(complete).toHaveBeenLastCalledWith(main, true, undefined, true);
  expect(
    screen.getByRole("button", { name: "Tentar novamente somente o auxiliar" }),
  ).toBeEnabled();
  expect(screen.getByLabelText("Intervalo *")).toBeDisabled();
  expect(screen.queryByText(/Vínculo visual salvo/)).not.toBeInTheDocument();
});

it("disables auxiliary loading for incompatible principal intervals and clears its selection", async () => {
  render(
    <CandleAcquisitionForm
      mode="binance"
      allowSecondary
      onComplete={vi.fn()}
    />,
  );
  const toggle = await screen.findByRole("checkbox", {
    name: "Carregar candles para o gráfico secundário",
  });
  await userEvent.click(toggle);
  expect(
    screen.getByLabelText("Intervalo dos candles auxiliares"),
  ).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText("Intervalo *"), "1m");
  expect(toggle).toBeDisabled();
  expect(toggle).not.toBeChecked();
  expect(
    screen.queryByLabelText("Intervalo dos candles auxiliares"),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText(/O intervalo principal de 1m não possui/),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Buscar candles" })).toBeEnabled();
  await userEvent.selectOptions(screen.getByLabelText("Intervalo *"), "5m");
  expect(toggle).toBeEnabled();
  expect(toggle).not.toBeChecked();
});

it("shows actual secondary metadata in the selected dataset card and clears it when the selection changes", async () => {
  const main = { ...dataset, id: "main-summary", name: "Principal" };
  const auxiliary = {
    ...main,
    id: "aux-summary",
    name: "Secundário",
    interval: "1m",
    candle_count: 1140,
    last_open_time_ms: main.last_open_time_ms + 240000,
  };
  server.use(
    http.post(apiBase + "/datasets/binance", async ({ request }) => {
      const body = (await request.json()) as { interval: string };
      return HttpResponse.json(body.interval === "5m" ? main : auxiliary);
    }),
    http.post(apiBase + "/datasets/main-summary/visual-sources", () =>
      HttpResponse.json(auxiliary),
    ),
  );
  const navigate = vi.fn();
  render(<NewCandles navigate={navigate} />);
  await userEvent.click(
    await screen.findByRole("checkbox", {
      name: "Carregar candles para o gráfico secundário",
    }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Buscar candles" }));
  const secondary = within(
    await screen.findByRole("region", { name: "Candles secundários" }),
  );
  expect(secondary.getByText("BTC/USDT · 1m")).toBeInTheDocument();
  expect(secondary.getByText("1.140 candles")).toBeInTheDocument();
  expect(secondary.getByText("Secundário")).toBeInTheDocument();
  expect(secondary.getByText(auxiliary.source)).toBeInTheDocument();
  expect(
    secondary.getByText(utc(auxiliary.first_open_time_ms)),
  ).toBeInTheDocument();
  expect(
    secondary.getByText(utc(auxiliary.last_open_time_ms)),
  ).toBeInTheDocument();
  expect(
    within(
      screen.getByRole("region", { name: "Candles principais" }),
    ).getByText("Principal"),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Criar sessão" }));
  expect(navigate).toHaveBeenCalledWith(
    "/sessions/new?dataset=main-summary&from=candles-new&auxiliary=aux-summary",
  );
  await userEvent.click(
    screen.getByRole("checkbox", {
      name: "Carregar candles para o gráfico secundário",
    }),
  );
  expect(
    screen.queryByRole("region", { name: "Candles secundários" }),
  ).not.toBeInTheDocument();
});

it.each([0, 1, 2, 5])(
  "loads an existing primary and %i saved secondary sources without allowing updates",
  async (sourceCount) => {
    const first = Date.UTC(2026, 10, 11, 13);
    const main = {
      ...dataset,
      id: "existing-main",
      interval: "1h",
      first_open_time_ms: first,
      last_open_time_ms: first + 3600000,
      candle_count: 2,
    };
    const sources = [
      {
        ...main,
        id: "saved-15m",
        name: "Secundário salvo 15m",
        interval: "15m",
        last_open_time_ms: first + 7200000 - 900000,
        candle_count: 8,
      },
      {
        ...main,
        id: "saved-1m",
        name: "Secundário salvo 1m",
        interval: "1m",
        last_open_time_ms: first + 7200000 - 60000,
        candle_count: 120,
      },
      ...[30, 3, 5].map((minutes) => ({
        ...main,
        id: `saved-${minutes}m`,
        name: `Secundário salvo ${minutes}m`,
        interval: `${minutes}m`,
        last_open_time_ms: first + 7200000 - minutes * 60000,
        candle_count: 120 / minutes,
      })),
    ].slice(0, sourceCount);
    const writes: string[] = [];
    server.use(
      http.get(apiBase + "/datasets", ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.has("cursor")
            ? { items: [main], next_cursor: null }
            : { items: sources, next_cursor: "main-page" },
        ),
      ),
      http.get(
        apiBase + "/datasets/existing-main/visual-sources",
        ({ request }) =>
          HttpResponse.json(
            new URL(request.url).searchParams.has("cursor")
              ? { items: sources.slice(1), next_cursor: null }
              : {
                  items: sources.slice(0, 1),
                  next_cursor: sources.length > 1 ? "next-source" : null,
                },
          ),
      ),
      http.post(apiBase + "/datasets/binance", () => {
        writes.push("acquire");
        return HttpResponse.json(main);
      }),
      http.post(apiBase + "/datasets/existing-main/visual-sources", () => {
        writes.push("link");
        return HttpResponse.json(sources[0] ?? main);
      }),
    );
    const navigate = vi.fn();
    render(<NewCandles navigate={navigate} />);
    await userEvent.selectOptions(
      await screen.findByLabelText("Intervalo *"),
      "1h",
    );
    fireEvent.change(screen.getByLabelText("Início (UTC)"), {
      target: { value: "2026-11-11T13:00:00" },
    });
    fireEvent.change(screen.getByLabelText("Fim (UTC)"), {
      target: { value: "2026-11-11T14:00:00" },
    });
    // Saved state must replace the draft, including a checkbox set differently by the user.
    if (sourceCount === 0) await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(
      screen.getByRole("button", { name: "Buscar candles" }),
    );
    await screen.findByText("Conjunto existente carregado");
    const checkbox = screen.getByRole("checkbox", {
      name: "Carregar candles para o gráfico secundário",
    });
    expect(checkbox).toBeDisabled();
    if (sourceCount) expect(checkbox).toBeChecked();
    else expect(checkbox).not.toBeChecked();
    expect(screen.getByLabelText("Símbolo *")).toBeDisabled();
    expect(screen.getByLabelText("Intervalo *")).toBeDisabled();
    expect(screen.getByLabelText("Início (UTC)")).toBeDisabled();
    expect(screen.getByLabelText("Fim (UTC)")).toBeDisabled();
    expect(screen.getByLabelText("Limite por requisição")).toBeDisabled();
    const submit = screen.getByRole("button", {
      name: "Conjunto já cadastrado",
    });
    expect(submit).toBeDisabled();
    fireEvent.submit(submit.closest("form")!);
    expect(writes).toEqual([]);
    const card = within(
      screen
        .getByRole("heading", { name: "Conjunto selecionado" })
        .closest("aside")!,
    );
    for (const source of sources) {
      expect(
        screen.getByRole("region", {
          name: `Secundário cadastrado ${source.name}`,
        }),
      ).toBeInTheDocument();
      if (sources.length > 1) {
        await userEvent.click(card.getByRole("tab", { name: source.interval }));
      } else {
        expect(card.queryByRole("tablist")).not.toBeInTheDocument();
      }
      expect(card.getByText(source.name)).toBeVisible();
    }
    if (sources.length > 1) {
      const ordered = [...sources].sort(
        (a, b) => parseInt(a.interval) - parseInt(b.interval),
      );
      expect(card.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(
        ordered.map((source) => source.interval),
      );
      expect(
        screen
          .getAllByRole("region", { name: /^Secundário cadastrado / })
          .map((region) => region.getAttribute("aria-label")),
      ).toEqual(
        ordered.map((source) => `Secundário cadastrado ${source.name}`),
      );
      const firstTab = card.getByRole("tab", { name: ordered[0].interval });
      firstTab.focus();
      await userEvent.keyboard("{ArrowRight}");
      const secondTab = card.getByRole("tab", { name: ordered[1].interval });
      expect(secondTab).toHaveFocus();
      expect(secondTab).toHaveAttribute("aria-selected", "true");
      expect(card.getByRole("tabpanel")).toHaveTextContent(ordered[1].name);
      expect(card.queryByText(ordered[0].name)).not.toBeInTheDocument();
      await userEvent.keyboard("{Home}");
      expect(firstTab).toHaveFocus();
      expect(card.getByRole("tabpanel")).toHaveTextContent(ordered[0].name);
    }
    expect(
      screen.getByRole("link", { name: "Editar candles secundários" }),
    ).toHaveAttribute("href", "#/candles/existing-main/edit");
    await userEvent.click(screen.getByRole("button", { name: "Criar sessão" }));
    expect(navigate).toHaveBeenCalledWith(
      "/sessions/new?dataset=existing-main&from=candles-new" +
        (sourceCount === 1 ? "&auxiliary=saved-15m" : ""),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Iniciar novo carregamento" }),
    );
    expect(screen.getByLabelText("Início (UTC)")).toBeEnabled();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(
      screen.getByRole("button", { name: "Buscar candles" }),
    ).toBeEnabled();
    expect(
      card.queryByText("Conjunto existente carregado"),
    ).not.toBeInTheDocument();
  },
);
