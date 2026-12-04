import {
  combinationParameterLabel,
  combinationParameterValue,
  combinationParameters,
} from "../combinations";
import type { CombinationDefinition, Strategy } from "../types";
import { AuxiliaryData } from "./AuxiliaryData";

export function CombinationSummary({
  combination,
  strategies = [],
}: {
  combination: CombinationDefinition;
  strategies?: Strategy[];
}) {
  return (
    <section
      aria-label="Configuração da combinação"
      className="combination-summary"
    >
      <h3>{combination.name}</h3>
      <p className="muted">
        {combination.kind === "custom"
          ? "Combinação livre"
          : `Configuração de ${combination.strategy_id}`}
      </p>
      <dl>
        {combinationParameters(combination).map(([key, value]) => {
          const auxiliary = key.split(" · ").at(-1) === "auxiliary_json";
          return (
            <div key={key}>
              <dt>{combinationParameterLabel(combination, key, strategies)}</dt>
              <dd
                className={
                  auxiliary ? "combination-auxiliary" : "combination-value"
                }
              >
                {auxiliary ? (
                  <AuxiliaryData value={value} />
                ) : (
                  String(
                    combinationParameterValue(
                      combination,
                      key,
                      value,
                      strategies,
                    ),
                  )
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
