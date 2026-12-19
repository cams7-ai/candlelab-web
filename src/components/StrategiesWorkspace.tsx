import { Icon } from "./Icon";
import { useEffect, useState } from "react";
import { Strategies } from "./Strategies";
import { Combinations } from "./Combinations";
import {
  strategyWorkspacePath,
  type StrategiesTab,
  type StrategyFilters,
} from "../strategies";

export function StrategiesWorkspace({
  tab,
  filters,
  onFiltersChange,
  navigate,
  editId,
  returnTo,
}: {
  tab: StrategiesTab;
  filters: StrategyFilters;
  onFiltersChange: (filters: StrategyFilters) => void;
  navigate: (path: string) => void;
  editId?: string | null;
  returnTo?: string | null;
}) {
  const [visitedCatalog, setVisitedCatalog] = useState(tab === "catalog");
  const [visitedCombinations, setVisitedCombinations] = useState(
    tab === "combinations",
  );
  useEffect(() => {
    if (tab === "combinations") setVisitedCombinations(true);
    else setVisitedCatalog(true);
  }, [tab]);
  const processingReturnTo =
    returnTo && /^\/sessions\/[^/]+\/runs\/new$/.test(returnTo)
      ? returnTo
      : undefined;
  return (
    <>
      {processingReturnTo && (
        <a className="strategy-back" href={`#${processingReturnTo}`}>
          <Icon name="back" />
          Voltar ao processamento
        </a>
      )}
      <header>
        <div>
          {tab === "combinations" && (
            <a
              className="breadcrumb"
              href={`#${strategyWorkspacePath({ filters, returnTo })}`}
              aria-label="Voltar para Estratégias"
            >
              <Icon name="back" />
              Estratégias
            </a>
          )}
          <h1>{tab === "combinations" ? "Combinações" : "Estratégias"}</h1>
          <p className="muted">
            {tab === "combinations"
              ? "Cadastre combinações para reutilizar em novos processamentos."
              : "Consulte o catálogo e personalize suas estratégias e combinações."}
          </p>
        </div>
        {tab === "catalog" && (
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() =>
                navigate(
                  strategyWorkspacePath({
                    filters,
                    tab: "combinations",
                    returnTo,
                  }),
                )
              }
            >
              <Icon name="add" />
              Nova combinação
            </button>
          </div>
        )}
      </header>
      <section
        id="strategies-catalog-panel"
        aria-label="Catálogo de estratégias"
        hidden={tab !== "catalog"}
      >
        {(visitedCatalog || tab === "catalog") && (
          <Strategies
            active={tab === "catalog"}
            embedded
            filters={filters}
            onFiltersChange={onFiltersChange}
            processingReturnTo={returnTo}
          />
        )}
      </section>
      <section
        id="strategies-combinations-panel"
        aria-label="Cadastro de combinações"
        hidden={tab !== "combinations"}
      >
        {(visitedCombinations || tab === "combinations") && (
          <Combinations
            active={tab === "combinations"}
            embedded
            navigate={navigate}
            editId={editId}
            returnTo={returnTo}
            listReturnTo={strategyWorkspacePath({ filters, returnTo })}
          />
        )}
      </section>
    </>
  );
}
