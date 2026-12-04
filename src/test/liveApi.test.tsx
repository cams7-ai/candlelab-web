/** Optional integration against a dedicated API + worker + real MongoDB/Redis.
 * Never targets the default app port. The harness owns and cleans its test DB.
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { http, passthrough } from "msw";
import { apiBase, request } from "../api";
import { NewRun } from "../components/NewRun";
import { SessionDetail } from "../components/SessionDetail";
import { server } from "./setup";
import { selectRunStrategy } from "./helpers/selectRunStrategy";
import type { Dataset, Session, Run, Indicator, Page } from "../types";

vi.mock("../components/Chart", () => ({
  Chart: ({ run, indicators }: { run?: Run; indicators: Indicator[] }) => (
    <div
      data-testid="live-chart"
      data-metadata={Object.keys(run?.series_metadata ?? {}).length}
    >
      {indicators.length} pontos do backend
    </div>
  ),
}));

it
  .skipIf(process.env.CANDLELAB_LIVE_API !== "1")
  .each(["MEAN_REVERSION@2", "MOMENTUM_RANKING@2"])(
  "executa %s no frontend com API, worker e persistência reais",
  async (strategyId) => {
    expect(apiBase).toBe("http://127.0.0.1:18004/api/v1");
    server.use(http.all(apiBase + "/*", () => passthrough()));
    const prices = [
      ...Array(40).fill(100),
      80,
      95,
      100,
      ...Array.from({ length: 20 }, (_, i) => 101 + i),
    ];
    const rows = prices.map((p, i) => [
      (i + 1) * 60000,
      String(p),
      String(p + 1),
      String(p - 1),
      String(p),
      String(i < 40 ? 10 : 30),
      (i + 2) * 60000 - 1,
      "100",
      1,
      "1",
      "1",
      "0",
    ]);
    const form = new FormData();
    form.set("symbol", "BTCUSDT");
    form.set("interval", "1m");
    form.set(
      "file",
      new File([JSON.stringify(rows)], "validacao-integrada-sintetica.json", {
        type: "application/json",
      }),
    );
    const dataset = await request<Dataset>("/datasets", {
      method: "POST",
      body: form,
    });
    const session = await request<Session>("/sessions", {
      method: "POST",
      body: JSON.stringify({
        name: "Validação integrada 0.4.0 — dados sintéticos",
        dataset_id: dataset.id,
        initial_cash: "1000",
        fee_rate: "0.001",
      }),
    });
    const navigate = vi.fn();
    const view = render(<NewRun id={session.id} navigate={navigate} />);
    await selectRunStrategy(strategyId);
    if (strategyId === "MOMENTUM_RANKING@2") {
      fireEvent.change(screen.getByLabelText("Dados auxiliares JSON"), {
        target: {
          value: JSON.stringify(
            rows.map((row) => ({
              open_time_ms: row[0],
              universe: {
                BTCUSDT: { roc: "5", liquidity: "10" },
                ETHUSDT: { roc: "2", liquidity: "2000000" },
              },
            })),
          ),
        },
      });
    }
    await userEvent.click(
      screen.getByRole("button", { name: /Iniciar processamento/ }),
    );
    await waitFor(() => expect(navigate).toHaveBeenCalled(), {
      timeout: 10000,
    });
    const runId = new URL(
      navigate.mock.calls[0][0],
      "http://localhost",
    ).searchParams.get("run")!;
    expect(runId).toBeTruthy();
    view.unmount();
    render(<SessionDetail id={session.id} runId={runId} navigate={vi.fn()} />);
    expect(
      await screen.findByText(
        "Concluído",
        { selector: "span.status" },
        { timeout: 20000 },
      ),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        Number(screen.getByTestId("live-chart").getAttribute("data-metadata")),
      ).toBeGreaterThan(0),
    );
    const run = await request<Run>("/runs/" + runId);
    expect(run.strategy_id).toBe(strategyId);
    expect(run.status).toBe("completed");
    const points = await request<Page<Indicator>>(
      `/runs/${runId}/series?kind=indicators&limit=1000`,
    );
    expect(points.items).toHaveLength(rows.length);
    if (strategyId === "MOMENTUM_RANKING@2") {
      expect(run.summary?.buy_fills).toBe(0);
      expect(points.items.every((p) => p.values.rank === null)).toBe(true);
    } else {
      expect(run.series_metadata?.bollinger_upper.pane).toBe("price");
    }
  },
  30000,
);
