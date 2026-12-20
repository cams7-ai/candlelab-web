import type { CombinationDefinition, Dataset, Strategy } from "../types";
import { CombinationParameters } from "./CombinationParameters";

export function RunCombinationParameters({
  definition,
  strategies,
  onChange,
  path = "run",
  dataset,
  onSourceBusyChange,
}: {
  definition: CombinationDefinition;
  strategies: Strategy[];
  onChange: (definition: CombinationDefinition) => void;
  path?: string;
  dataset?: Dataset;
  onSourceBusyChange?: (id: string, busy: boolean) => void;
}) {
  const members =
    definition.kind === "custom"
      ? definition.members
      : [
          {
            strategy_id: definition.strategy_id ?? "",
            parameters: definition.parameters,
            auxiliary_filename: definition.auxiliary_filename,
          },
        ];
  return (
    <>
      <CombinationParameters
        idPrefix={path}
        dataset={dataset}
        onSourceBusyChange={onSourceBusyChange}
        members={members}
        strategies={strategies}
        onChange={(updated) =>
          onChange(
            definition.kind === "custom"
              ? { ...definition, members: updated }
              : {
                  ...definition,
                  parameters: updated[0].parameters,
                  auxiliary_filename: updated[0].auxiliary_filename,
                },
          )
        }
      />
      {members.map(
        (member, index) =>
          member.combination && (
            <section
              className="combination-member"
              key={index}
              aria-label={`Parâmetros do grupo ${member.combination.name}`}
            >
              <h3>{member.combination.name}</h3>
              <RunCombinationParameters
                definition={member.combination}
                strategies={strategies}
                path={`${path}-${index}`}
                dataset={dataset}
                onSourceBusyChange={onSourceBusyChange}
                onChange={(combination) =>
                  onChange({
                    ...definition,
                    members: definition.members.map((item, i) =>
                      i === index ? { ...item, combination } : item,
                    ),
                  })
                }
              />
            </section>
          ),
      )}
    </>
  );
}
