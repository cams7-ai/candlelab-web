import type { Dataset } from "./types";

export const isExternalObservationSource = (id: string) =>
  ["OPEN_INTEREST@1", "ANALYST_PRICE_TARGET@1"].includes(id);

export interface ExternalObservationSource {
  id: string;
  indicatorId: string;
  symbol: string;
  currency?: string;
  name: string;
  source: string;
  snapshot?: string;
  count: number;
}

// Mirrors the published observation contract. The API remains authoritative
// for validation and for deciding which observations apply to each candle.
export function validateExternalObservations(
  id: string,
  raw: string,
  parameters: Record<string, string | number>,
  dataset?: Dataset,
) {
  let rows: unknown;
  try {
    rows = JSON.parse(raw);
  } catch {
    throw new Error("Dados auxiliares: JSON inválido.");
  }
  if (!Array.isArray(rows) || rows.length > 100_000)
    throw new Error("Use uma lista JSON com até 100000 observações.");
  const oi = id === "OPEN_INTEREST@1";
  if (oi && !rows.length)
    throw new Error(
      "Importe observações reais de interesse em aberto de derivativos.",
    );
  if (oi && dataset && parameters.contract_symbol !== dataset.symbol)
    throw new Error(
      "O contrato de Open Interest deve corresponder ao ativo da sessão.",
    );
  const timeKey = oi ? "observed_at_ms" : "published_at_ms";
  let previous = -1;
  for (const [index, value] of rows.entries()) {
    const fail = (message: string): never => {
      throw new Error(`Observação ${index + 1}: ${message}`);
    };
    if (!value || typeof value !== "object" || Array.isArray(value))
      fail("informe um objeto de observação.");
    const row = value as Record<string, unknown>;
    const stamp = (key: string) => {
      const time = row[key];
      if (
        typeof time !== "number" ||
        !Number.isSafeInteger(time) ||
        time < 0 ||
        time > 8_640_000_000_000_000
      )
        fail(`${key} deve ser um timestamp inteiro em milissegundos.`);
      return time as number;
    };
    const time = stamp(timeKey);
    if (time <= previous)
      fail("os timestamps devem ser crescentes, sem duplicatas.");
    previous = time;
    const decimal = (key: string, positive = false) => {
      const value = row[key];
      if (
        typeof value !== "string" ||
        value.length > 40 ||
        !/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(value)
      )
        fail(`${key} deve ser um decimal em string.`);
      const [whole, fraction = ""] = String(value).split(".");
      const exact = BigInt(whole + fraction.padEnd(12, "0"));
      if (
        exact > 1_000_000_000_000n * 1_000_000_000_000n ||
        (positive && exact === 0n)
      )
        fail(`${key} está fora dos limites permitidos.`);
      return exact;
    };
    if (oi) {
      decimal("quantity");
      decimal("value_usdt");
    } else {
      if (
        typeof row.symbol !== "string" ||
        !/^[A-Z0-9]{2,30}$/.test(row.symbol) ||
        (dataset && row.symbol !== dataset.symbol)
      )
        fail("o símbolo deve corresponder ao ativo da sessão.");
      if ((row.currency ?? "USDT") !== (parameters.quote_currency ?? "USDT"))
        fail("a moeda deve corresponder à moeda declarada.");
      if (stamp("horizon_end_ms") <= time)
        fail("o horizonte deve terminar após a publicação.");
      const low = decimal("low", true),
        mean = decimal("mean", true),
        high = decimal("high", true);
      if (low > mean || mean > high) fail("exija low <= mean <= high.");
      if (
        !Number.isInteger(row.analyst_count) ||
        Number(row.analyst_count) < 1 ||
        Number(row.analyst_count) > 100_000
      )
        fail("analyst_count deve ser um inteiro de 1 a 100000.");
      if (
        typeof row.provider !== "string" ||
        !row.provider.trim() ||
        row.provider.length > 200
      )
        fail("informe o fornecedor em provider.");
      if (
        typeof row.source_url !== "string" ||
        row.source_url.length > 2000 ||
        !/^https:\/\/[^\s]+$/.test(row.source_url)
      )
        fail("informe uma source_url HTTPS verificável.");
    }
  }
  return rows.length;
}

export function externalObservationIssue(
  id: string,
  parameters: Record<string, string | number>,
  dataset?: Dataset,
) {
  if (!isExternalObservationSource(id)) return undefined;
  try {
    validateExternalObservations(
      id,
      String(parameters.snapshot_json ?? "[]"),
      parameters,
      dataset,
    );
  } catch (error) {
    return error instanceof Error ? error.message : "Fonte externa inválida.";
  }
}
