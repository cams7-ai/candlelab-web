import {
  parseSecondarySignals,
  secondaryContractFor,
  normalizeSecondarySignals,
} from "./secondarySignals";
import type { RunRequest } from "./api";
import { normalizeCombination } from "./combinations";
import { defaultExecution } from "./execution";
import type {
  Dataset,
  Run,
  Session,
  Strategy,
  StrategyCombination,
} from "./types";
import { strategyParameters } from "./utils";

// Compare decimal strings without rounding monetary values through Number.
export function configurationKey(value: unknown): string {
  function normalize(value: unknown): unknown {
    if (typeof value === "number") return normalize(String(value));
    if (typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value)) {
      const negative = value.startsWith("-");
      const [whole, fraction = ""] = value.replace(/^-/, "").split(".");
      const integer = whole.replace(/^0+(?=\d)/, "");
      const decimals = fraction.replace(/0+$/, "");
      const result = integer + (decimals ? "." + decimals : "");
      return negative && result !== "0" ? "-" + result : result;
    }
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k, normalize(v)]),
      );
    return value;
  }
  return JSON.stringify(normalize(value));
}

export function matchesRunConfiguration(
  run: Run,
  body: RunRequest,
  session: Session,
  dataset: Dataset,
  strategies: Strategy[],
  combinations: StrategyCombination[],
): boolean {
  if (run.session_id !== session.id || run.kind === "analysis") return false;
  if (
    run.dataset_snapshot &&
    (run.dataset_snapshot.id !== dataset.id ||
      run.dataset_snapshot.content_hash !== dataset.content_hash)
  )
    return false;
  if (run.policy?.forced_end_policy) return false;
  try {
    let selection: {
      strategy_id: string;
      parameters: Record<string, string | number>;
      auxiliary_filename?: string | null;
    };
    if ("combination_id" in body) {
      const saved = combinations.find(
        (item) => item.id === body.combination_id,
      );
      if (!saved) return false;
      const definition = normalizeCombination(saved, strategies);
      selection =
        definition.kind === "custom"
          ? {
              strategy_id: "CUSTOM_COMBINATION@1",
              parameters: { definition_json: JSON.stringify(definition) },
            }
          : {
              strategy_id: definition.strategy_id!,
              parameters: definition.parameters,
              auxiliary_filename: definition.auxiliary_filename,
            };
    } else selection = body;
    if (
      run.strategy_id !== selection.strategy_id ||
      (run.auxiliary_filename || null) !==
        (selection.auxiliary_filename || null)
    )
      return false;
    const parameters = (values: Run["parameters"]) => {
      const strategy = strategies.find(
        (item) => item.id === selection.strategy_id,
      );
      const normalized = strategy
        ? strategyParameters(strategy, values)
        : values;
      return Object.fromEntries(
        Object.entries(normalized).map(([key, value]) => {
          if (key === "definition_json") {
            // A saved configuration's name and ID do not affect its execution.
            const definition = JSON.parse(String(value), (key, value) =>
              key === "name" || key === "id" ? undefined : value,
            );
            return [key, definition];
          }
          return [key, value];
        }),
      );
    };
    if (
      configurationKey(parameters(run.parameters)) !==
      configurationKey(parameters(selection.parameters))
    )
      return false;
    const previousSecondary = run.policy?.secondary_signals;
    if (!!body.secondary_signals !== !!previousSecondary) return false;
    if (
      body.secondary_signals &&
      run.policy?.secondary_contract !==
        secondaryContractFor(body.secondary_signals)
    )
      return false;
    const parsedSecondary = parseSecondarySignals(previousSecondary);
    if (
      body.secondary_signals &&
      (!parsedSecondary ||
        configurationKey(normalizeSecondarySignals(body.secondary_signals)) !==
          configurationKey(normalizeSecondarySignals(parsedSecondary)))
    )
      return false;
    const previousProfile = run.policy?.execution_profile;
    if (!body.execution)
      return (
        !previousProfile && run.policy?.execution_policy !== "UNIFORM_SPOT@1"
      );
    if (!previousProfile) return false;
    const profile = (value: object) => ({
      ...defaultExecution,
      intrabar_dataset_id: null,
      ...value,
    });
    return (
      configurationKey(profile(body.execution)) ===
      configurationKey(profile(JSON.parse(previousProfile)))
    );
  } catch {
    // An unrecognized historical configuration is not proof of equivalence.
    return false;
  }
}
