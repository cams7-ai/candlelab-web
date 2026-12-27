import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FinancialSummary } from "../components/SessionDetail";
import { NewRun } from "../components/NewRun";
import { session, summary } from "../mocks/fixtures";
import { formatPercent } from "../utils";
import { selectRunStrategy } from "./helpers/selectRunStrategy";

it("arredonda somente a apresentação dos percentuais preservando o resultado original", () => {
  const source = {
    ...summary,
    win_rate_pct: "15.384615384615384615384615384615",
    return_pct: "-4.144351453401939",
    max_drawdown_pct: "4.5679488070584645",
  };
  const before = JSON.stringify(source);
  render(<FinancialSummary summary={source} />);
  for (const value of ["15,38%", "-4,14%", "4,57%"]) {
    expect(screen.getByText(value)).toBeInTheDocument();
  }
  expect(JSON.stringify(source)).toBe(before);
  expect(formatPercent(null)).toBe("Indisponível");
  expect(formatPercent("0")).toBe("0,00");
  expect(formatPercent("100")).toBe("100,00");
});

it("explica o limite diário somente ao selecionar uma estratégia com essa proteção", async () => {
  render(<NewRun id={session.id} navigate={vi.fn()} />);
  await screen.findByRole("button", { name: "Selecionar estratégia" });
  expect(
    screen.queryByText(/O limite de perda diária é medido/),
  ).not.toBeInTheDocument();
  await selectRunStrategy("TV_BAR_UP_DOWN@1");
  const notice = screen.getByText(/O limite de perda diária é medido/);
  expect(notice).toHaveTextContent("verificado no fechamento");
  expect(notice).toHaveTextContent("próxima abertura");
  expect(notice).toHaveTextContent("perda superior ao limite configurado");
});
