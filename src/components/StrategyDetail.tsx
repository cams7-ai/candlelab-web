import {
  StrategyInformation,
  StrategyComposition as Composition,
} from "./StrategyInformation";
import { Icon } from "./Icon";
import { useState } from "react";
import {
  strategyPath,
  strategyRole,
  useStrategyCatalog,
  strategyListReturn,
  withStrategyTrail,
  readStrategyTrail,
  type StrategyOrigin,
  combinationPath,
  strategyWorkspacePath,
  readStrategyFilters,
} from "../strategies";
import { Empty, ErrorNotice, Loading } from "./common";
import { useCombinationDeletion } from "./CombinationDeletion";
import { StrategyConfigurationForm } from "./StrategyConfigurationForm";

export function StrategyDetail({
  id,
  source,
  navigate,
  returnTo,
  trail,
}: {
  id: string;
  source: "catalog" | "saved";
  returnTo?: string | null;
  trail?: string | null;
  navigate: (path: string) => void;
}) {
  const query = useStrategyCatalog([
    ...(source === "catalog" ? [id] : []),
    ...readStrategyTrail(trail)
      .filter((entry) => entry.source === "catalog")
      .map((entry) => entry.id),
  ]);
  const [configuring, setConfiguring] = useState(false);
  const strategy =
    source === "catalog"
      ? query.data?.definitions.find((item) => item.id === id)
      : undefined;
  const combination =
    source === "saved"
      ? query.data?.combinations.find((item) => item.id === id)
      : undefined;
  const configurableStrategy =
    strategy ??
    (combination?.kind !== "custom"
      ? query.data?.definitions.find(
          (item) => item.id === combination?.strategy_id,
        )
      : undefined);
  const backPath = strategyListReturn(returnTo);
  const listUrl = new URL(backPath, "http://local");
  function originName(origin: StrategyOrigin) {
    return origin.source === "catalog"
      ? query.data?.definitions.find((item) => item.id === origin.id)?.name
      : query.data?.combinations.find((item) => item.id === origin.id)?.name;
  }
  const origins = readStrategyTrail(trail).filter(
    (origin) => !query.data || originName(origin),
  );
  const previous = origins[origins.length - 1];
  const previousPath = previous
    ? withStrategyTrail(
        previous.source === "catalog"
          ? strategyPath(previous.id)
          : combinationPath(previous.id),
        backPath,
        origins.slice(0, -1),
      )
    : backPath;
  const childOrigins = [...origins, { id, source }];
  const detailPath = (strategyId: string) =>
    withStrategyTrail(strategyPath(strategyId), backPath, childOrigins);
  const deletion = useCombinationDeletion(() => navigate(previousPath));
  const name = strategy?.name ?? combination?.name;
  return (
    <>
      <a className="strategy-back" href={`#${previousPath}`}>
        <Icon name="back" />
        {previous
          ? originName(previous)
            ? `Voltar aos detalhes de ${originName(previous)}`
            : "Voltar aos detalhes da estratégia"
          : new URL(backPath, "http://local").searchParams.get("tab") ===
              "combinations"
            ? "Voltar às combinações"
            : "Voltar à lista de estratégias"}
      </a>
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={query.retry} />
      ) : !name ? (
        <section className="panel">
          <h1>Estratégia não encontrada</h1>
          <Empty>
            Esta estratégia ou combinação não está disponível. Volte à lista
            para consultar as opções atuais.
          </Empty>
        </section>
      ) : (
        <>
          <header className="strategy-detail-header">
            <div>
              <span className="strategy-badge">
                {combination
                  ? combination.kind === "strategy"
                    ? "Configuração personalizada"
                    : "Combinação cadastrada"
                  : strategyRole(strategy)}
              </span>
              <h1>{name}</h1>
              <p className="muted strategy-catalog-id">{id}</p>
            </div>
            {strategy && (
              <button
                type="button"
                className="primary"
                disabled={configuring}
                onClick={() => setConfiguring(true)}
              >
                <Icon name="add" />
                Criar configuração personalizada
              </button>
            )}
            {combination && (
              <div className="actions">
                {combination.kind !== "strategy" && (
                  <a
                    className="button-link"
                    href={`#${strategyWorkspacePath({
                      tab: "combinations",
                      editId: combination.id,
                      filters: readStrategyFilters(listUrl.searchParams),
                      returnTo: listUrl.searchParams.get("returnTo"),
                    })}`}
                  >
                    <Icon name="edit" />
                    Editar combinação
                  </a>
                )}
                {configurableStrategy && (
                  <button
                    type="button"
                    disabled={configuring || deletion.busy}
                    onClick={() => setConfiguring(true)}
                  >
                    <Icon name="parameters" />
                    Editar parâmetros
                  </button>
                )}
                <button
                  type="button"
                  className="danger-outline"
                  disabled={deletion.busy}
                  onClick={() => deletion.choose(combination)}
                >
                  <Icon name="delete" />
                  {combination.kind === "strategy"
                    ? "Excluir configuração"
                    : "Excluir combinação"}
                </button>
              </div>
            )}
          </header>
          {configuring && configurableStrategy && (
            <StrategyConfigurationForm
              key={combination?.id ?? configurableStrategy.id}
              strategy={configurableStrategy}
              processingReturnTo={listUrl.searchParams.get("returnTo")}
              existing={combination}
              onCancel={() => setConfiguring(false)}
              onSaved={(saved) => {
                setConfiguring(false);
                if (combination?.id === saved.id) query.retry();
                else
                  navigate(
                    withStrategyTrail(
                      combinationPath(saved.id),
                      backPath,
                      childOrigins,
                    ),
                  );
              }}
            />
          )}
          {strategy && (
            <StrategyInformation
              strategy={strategy}
              strategies={query.data?.definitions ?? []}
              detailPath={detailPath}
              showSource={!configuring}
            />
          )}
          {combination && (
            <>
              <section
                className="panel"
                aria-labelledby="saved-composition-title"
              >
                <h2 id="saved-composition-title">Composição e parâmetros</h2>
                <p className="muted">
                  {combination.kind === "custom"
                    ? "Combinação livre com regras próprias de compra e venda."
                    : combination.kind === "strategy"
                      ? "Configuração personalizada de uma estratégia do catálogo."
                      : "Configuração salva de uma receita publicada."}
                </p>
                <Composition
                  definition={combination}
                  strategies={query.data?.definitions ?? []}
                  detailPath={detailPath}
                />
              </section>
              <section className="panel">
                <h2>Histórico e reutilização</h2>
                <p>
                  Editar ou excluir este cadastro não altera os processamentos
                  anteriores nem as cópias incorporadas em outras combinações.
                </p>
              </section>
            </>
          )}
        </>
      )}
      {deletion.dialog}
    </>
  );
}
