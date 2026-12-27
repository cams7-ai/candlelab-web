import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ExecutionSettings } from "../components/ExecutionSettings";
import { defaultExecution } from "../execution";

it("explica a liquidação trimestral conforme o relógio de execução", () => {
  const props = {
    value: defaultExecution,
    onChange: vi.fn(),
    quarterly: true,
    onQuarterly: vi.fn(),
    disabled: false,
    symbol: "BTCUSDT",
  };
  const view = render(<ExecutionSettings {...props} secondaryEnabled />);
  const quarterly = () =>
    screen.getByText(/Cria uma sessão por trimestre observado/);
  expect(quarterly()).toHaveTextContent(
    "última abertura principal de cada trimestre",
  );
  expect(quarterly()).not.toHaveTextContent("fechamento final");
  expect(
    screen.getByRole("option", {
      name: "Liquidar na última abertura principal",
    }),
  ).toBeInTheDocument();
  view.rerender(<ExecutionSettings {...props} secondaryEnabled={false} />);
  expect(quarterly()).toHaveTextContent(
    "liquida a posição no seu fechamento final",
  );
  expect(quarterly()).not.toHaveTextContent("última abertura principal");
  expect(
    screen.getByRole("option", { name: "Liquidar no fechamento final" }),
  ).toBeInTheDocument();
});
