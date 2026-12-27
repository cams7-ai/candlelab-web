import { useId } from "react";
import type {
  CombinationDefinition,
  ParameterSchema,
  Strategy,
} from "../types";
import { parameterDisplayValue, parameterLabel } from "../utils";
import { ruleLabel } from "../combinations";
import { strategyRole } from "../strategies";
import { Icon } from "./Icon";
import { AuxiliaryData } from "./AuxiliaryData";
import {
  StrategySourceInformation,
  sourceInformation,
} from "./StrategySourceInformation";

function ParameterValues({
  values,
  strategy,
  auxiliaryFilename,
}: {
  auxiliaryFilename?: string | null;
  values: Record<string, string | number>;
  strategy?: Strategy;
}) {
  return Object.keys(values).length ? (
    <dl className="strategy-parameter-values">
      {Object.entries(values).map(([key, value]) => {
        const source = strategy ? sourceInformation(strategy.id) : undefined;
        const spotSource = !!source && key === "auxiliary_json";
        return (
          <div key={key}>
            <dt>
              {spotSource
                ? `Fonte de ${source?.name}`
                : parameterLabel(key, strategy)}
            </dt>
            <dd
              className={
                spotSource ? "auxiliary-data-summary" : "combination-value"
              }
            >
              {spotSource ? (
                <>
                  <span>{auxiliaryFilename ?? "Observações salvas"}</span>
                  <AuxiliaryData value={value} summaryOnly />
                </>
              ) : (
                String(
                  parameterDisplayValue(
                    value,
                    strategy?.parameters_schema.properties[key],
                  ),
                )
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  ) : (
    <p className="muted">Sem parâmetros adicionais.</p>
  );
}

export function StrategyComposition({
  definition,
  strategies,
  detailPath,
}: {
  definition: CombinationDefinition;
  strategies: Strategy[];
  detailPath: (id: string) => string;
}) {
  if (definition.kind !== "custom") {
    const strategy = strategies.find(
      (item) => item.id === definition.strategy_id,
    );
    return (
      <>
        <p>
          {definition.kind === "strategy" ? "Estratégia base:" : "Receita:"}{" "}
          <a href={`#${detailPath(definition.strategy_id!)}`}>
            {strategy?.name ?? definition.strategy_id}
          </a>
        </p>
        <ParameterValues
          values={definition.parameters}
          strategy={strategy}
          auxiliaryFilename={definition.auxiliary_filename}
        />
      </>
    );
  }
  return (
    <>
      <dl className="strategy-facts">
        <div>
          <dt>Regra de compra</dt>
          <dd>{ruleLabel(definition.buy_rule)}</dd>
        </div>
        <div>
          <dt>Regra de venda</dt>
          <dd>{ruleLabel(definition.sell_rule)}</dd>
        </div>
        <div>
          <dt>Membros</dt>
          <dd>{definition.members.length}</dd>
        </div>
      </dl>
      <ol className="strategy-member-list">
        {definition.members.map((member, index) => {
          const strategy = strategies.find(
            (item) => item.id === member.strategy_id,
          );
          return (
            <li key={index}>
              {member.combination ? (
                <>
                  <strong>{member.combination.name}</strong>
                  <span className="strategy-badge">Grupo incorporado</span>
                  <details>
                    <summary>
                      <Icon name="combination" />
                      Ver grupo {member.combination.name}
                    </summary>
                    <StrategyComposition
                      definition={member.combination}
                      strategies={strategies}
                      detailPath={detailPath}
                    />
                  </details>
                </>
              ) : (
                <>
                  <a href={`#${detailPath(member.strategy_id)}`}>
                    {strategy?.name ?? member.strategy_id}
                  </a>
                  <span className="strategy-badge">
                    {strategyRole(strategy)}
                  </span>
                  <ParameterValues
                    values={member.parameters}
                    strategy={strategy}
                    auxiliaryFilename={member.auxiliary_filename}
                  />
                </>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}

function parameterRange(schema: ParameterSchema) {
  if (schema.enum)
    return schema.enum
      .map((value) => parameterDisplayValue(value, schema))
      .join(" · ");
  const min = schema["x-min"] ?? schema["x-decimal-minimum"] ?? schema.minimum;
  const max = schema["x-max"] ?? schema["x-decimal-maximum"] ?? schema.maximum;
  const exclusiveMin =
    schema["x-decimal-exclusiveMinimum"] ?? schema.exclusiveMinimum;
  const exclusiveMax =
    schema["x-decimal-exclusiveMaximum"] ?? schema.exclusiveMaximum;
  const bounds = [
    min != null ? `≥ ${min}` : undefined,
    max != null ? `≤ ${max}` : undefined,
    exclusiveMin != null ? `> ${exclusiveMin}` : undefined,
    exclusiveMax != null ? `< ${exclusiveMax}` : undefined,
  ].filter(Boolean);
  return bounds.join(" · ") || "Não informado";
}

export function StrategyInformation({
  strategy,
  strategies,
  detailPath,
  showSource = true,
}: {
  strategy: Strategy;
  strategies: Strategy[];
  detailPath: (id: string) => string;
  showSource?: boolean;
}) {
  const prefix = useId();
  const defaultParameters = Object.entries(
    strategy.parameters_schema.properties,
  ).filter(
    ([key]) => !sourceInformation(strategy.id) || key !== "auxiliary_json",
  );
  return (
    <>
      <section className="panel" aria-labelledby={`${prefix}-rules`}>
        <h2 id={`${prefix}-rules`}>Regras e funcionamento</h2>
        <p>{strategy.rules || "Regras não informadas no catálogo."}</p>
        <dl className="strategy-facts">
          <div>
            <dt>Categoria</dt>
            <dd>
              {strategy.category === "legacy" || !strategy.category
                ? "Estratégia clássica"
                : strategy.category === "combination"
                  ? "Combinação publicada"
                  : "Estratégia individual"}
            </dd>
          </div>
          <div>
            <dt>Composição livre</dt>
            <dd>
              {strategy.combinable
                ? "Disponível"
                : strategy.required_data?.length
                  ? "Indisponível: exige dados auxiliares externos"
                  : "Indisponível: exige uma política de execução própria"}
            </dd>
          </div>
        </dl>
        {strategy.limitations && (
          <div className="strategy-limitations">
            <h3>Limitações</h3>
            <p>{strategy.limitations}</p>
          </div>
        )}
      </section>
      {!!strategy.components?.length && (
        <section className="panel" aria-labelledby={`${prefix}-components`}>
          <h2 id={`${prefix}-components`}>Componentes da receita</h2>
          <ul className="strategy-recipe-list">
            {strategy.components.map((component) => (
              <li key={component.strategy_id}>
                <a href={`#${detailPath(component.strategy_id)}`}>
                  {strategies.find((item) => item.id === component.strategy_id)
                    ?.name ?? component.strategy_id}
                </a>
                <span className="strategy-badge">
                  {component.role === "filter"
                    ? "Filtro de compra"
                    : component.role === "exit"
                      ? "Saída"
                      : "Sinal"}
                </span>
                {component.parameter_overrides && (
                  <p className="muted">
                    Configuração da receita:{" "}
                    {Object.entries(component.parameter_overrides)
                      .map(([key, value]) => {
                        const base = strategies.find(
                          (item) => item.id === component.strategy_id,
                        );
                        return `${parameterLabel(key, base)}: ${parameterDisplayValue(value, base?.parameters_schema.properties[key])}`;
                      })
                      .join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {!!strategy.required_data?.length && (
            <p className="muted">
              Esta receita depende de dados auxiliares externos e não pode ser
              reproduzida na composição livre OHLCV. Use uma configuração da
              receita publicada com os dados exigidos.
            </p>
          )}
        </section>
      )}
      <section className="panel" aria-labelledby={`${prefix}-parameters`}>
        <h2 id={`${prefix}-parameters`}>Parâmetros padrão</h2>
        {defaultParameters.length ? (
          <div className="table-wrap">
            <table className="strategy-parameters-table">
              <caption className="sr-only">
                Parâmetros padrão de {strategy.name}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Parâmetro</th>
                  <th scope="col">Padrão</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Limites</th>
                </tr>
              </thead>
              <tbody>
                {defaultParameters.map(([key, schema]) => (
                  <tr key={key}>
                    <td data-label="Parâmetro">
                      <strong>{parameterLabel(key, strategy)}</strong>
                      <small className="muted strategy-catalog-id">{key}</small>
                      {schema.description && (
                        <p className="muted">{schema.description}</p>
                      )}
                    </td>
                    <td data-label="Padrão">
                      <div className="combination-value">
                        {String(
                          parameterDisplayValue(
                            strategy.defaults[key] ??
                              schema.default ??
                              "Não informado",
                            schema,
                          ),
                        )}
                      </div>
                    </td>
                    <td data-label="Tipo">
                      {schema.contentMediaType === "application/json"
                        ? "JSON"
                        : schema.type === "integer"
                          ? "Inteiro"
                          : schema.type === "number" ||
                              schema["x-min"] != null ||
                              schema["x-max"] != null ||
                              schema["x-decimal-minimum"] != null ||
                              schema["x-decimal-maximum"] != null ||
                              schema["x-decimal-exclusiveMinimum"] != null ||
                              schema["x-decimal-exclusiveMaximum"] != null ||
                              schema.minimum != null ||
                              schema.maximum != null
                            ? "Decimal"
                            : "Texto"}
                    </td>
                    <td data-label="Limites">{parameterRange(schema)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">
            Esta estratégia não possui parâmetros configuráveis.
          </p>
        )}
      </section>
      {showSource && <StrategySourceInformation strategyId={strategy.id} />}
      <section className="panel" aria-labelledby={`${prefix}-data`}>
        <h2 id={`${prefix}-data`}>Dados necessários</h2>
        {strategy.required_data?.length ? (
          <>
            <p>
              Além dos candles da sessão, esta estratégia exige observações
              auxiliares com os campos:
            </p>
            <ul className="strategy-data-fields">
              {strategy.required_data.map((field) => (
                <li key={field}>
                  <code>{field}</code>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>Utiliza os candles da sessão, sem dados auxiliares externos.</p>
        )}
      </section>
    </>
  );
}
