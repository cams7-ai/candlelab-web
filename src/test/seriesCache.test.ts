import { expect, it } from "vitest";
import { SeriesCache } from "../seriesCache";

it("retains all 17 small session results and releases them on clear", () => {
  const cache = new SeriesCache<number[]>();
  for (let i = 0; i < 17; i++) cache.set(String(i), [i]);
  for (let i = 0; i < 17; i++) expect(cache.get(String(i))).toEqual([i]);
  cache.clear();
  expect(cache.get("0")).toBeUndefined();
});

it("evicts the least recently used result when the size budget is exceeded", () => {
  const cache = new SeriesCache<string>(60);
  cache.set("a", "123456");
  cache.set("b", "123456");
  cache.set("c", "123456");
  cache.get("a");
  cache.set("d", "123456");
  expect(cache.get("b")).toBeUndefined();
  expect(cache.get("a")).toBe("123456");
  expect(cache.get("d")).toBe("123456");
  cache.set("huge", "x".repeat(100));
  expect(cache.get("huge")).toBeUndefined();
  expect(cache.get("a")).toBe("123456");
});

it("also bounds the number of tiny entries and accounts for replacements", () => {
  const cache = new SeriesCache<string>(1000, 2);
  cache.set("a", "old");
  cache.set("a", "new");
  cache.set("b", "second");
  expect(cache.get("a")).toBe("new");
  cache.set("c", "third");
  expect(cache.get("b")).toBeUndefined();
});
