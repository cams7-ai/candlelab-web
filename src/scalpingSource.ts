import type { Dataset } from "./types";

export function validateScalpingObservations(raw: string) {
  if (new TextEncoder().encode(raw).length > 8 * 1024 * 1024)
    throw new Error("Arquivo auxiliar excede 8 MiB.");
  const rows = JSON.parse(raw) as Record<string, unknown>[];
  if (!Array.isArray(rows) || !rows.length || rows.length > 100000)
    throw new Error("Importe uma lista de 1 a 100000 observações.");
  let previous = -1;
  for (const row of rows) {
    if (
      !row ||
      typeof row !== "object" ||
      !Number.isSafeInteger(row.open_time_ms) ||
      Number(row.open_time_ms) < 0 ||
      Number(row.open_time_ms) <= previous
    )
      throw new Error("Timestamps devem ser inteiros, únicos e crescentes.");
    previous = Number(row.open_time_ms);
    for (const key of ["bid", "ask", "flow", "capacity_base"]) {
      const value = row[key];
      if (
        typeof value !== "string" ||
        !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(value) ||
        Math.abs(Number(value)) > 1e12 ||
        (key === "flow" ? Math.abs(Number(value)) > 1 : Number(value) <= 0)
      )
        throw new Error(
          `Campo ${key} inválido: use uma string decimal nos limites da estratégia.`,
        );
    }
    if (Number(row.bid) > Number(row.ask)) throw new Error("Exija bid <= ask.");
  }
  return rows;
}

export function validateScalpingCoverage(raw: string, dataset: Dataset) {
  const rows = validateScalpingObservations(raw);
  const step = (
    { "1m": 60000, "5m": 300000, "1h": 3600000 } as Record<string, number>
  )[dataset.interval];
  if (
    !step ||
    rows.length !== dataset.candle_count ||
    rows.at(-1)?.open_time_ms !== dataset.last_open_time_ms ||
    rows.some(
      (row, i) => row.open_time_ms !== dataset.first_open_time_ms + i * step,
    )
  )
    throw new Error(
      "A fonte deve conter exatamente uma observação por abertura do dataset, sem lacunas ou timestamps extras.",
    );
  return rows.length;
}
