import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useSessionViewState } from "../useSessionViewState";

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

it("preserva eventos desativados ao remontar e isola as sessões", () => {
  const first = renderHook(() =>
    useSessionViewState("session-a", "signals", true),
  );
  act(() => first.result.current[1](false));
  first.unmount();
  const other = renderHook(() =>
    useSessionViewState("session-b", "signals", true),
  );
  expect(other.result.current[0]).toBe(true);
  other.unmount();
  const restored = renderHook(() =>
    useSessionViewState("session-a", "signals", true),
  );
  expect(restored.result.current[0]).toBe(false);
});

it("continua funcionando quando o navegador bloqueia o armazenamento", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const view = renderHook(() =>
    useSessionViewState("session-a", "fills", true),
  );
  expect(view.result.current[0]).toBe(true);
  act(() => view.result.current[1](false));
  expect(view.result.current[0]).toBe(false);
});
