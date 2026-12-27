import { ListDetails } from "./ListDetails";
import {
  canonicalStrategies,
  strategyDefinitions,
  strategyReferences,
  type StrategyCatalog,
} from "../strategyDefinitions";
import { IconButton } from "./IconButton";
import { JsonParameterInput } from "./JsonParameterInput";
import { appendCombinationMembers } from "./CombinationParameters";
import { RunCombinationParameters } from "./RunCombinationParameters";
import { CombinationSummary } from "./CombinationSummary";
import { ParameterSelect } from "./ParameterSelect";
import { Icon } from "./Icon";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, request } from "../api";
import { useQuery, useRefreshOnActivate, useSourceActivity } from "../hooks";
import type {
  Dataset,
  Session,
  CombinationDefinition,
  CombinationMember,
  Strategy,
} from "../types";
import { parameterLabel, parameterValue } from "../utils";
import {
  compositionCompatible,
  gridCount,
  gridCombinationError,
  memberKey,
  ruleLabel,
} from "../combinations";
import { ErrorNotice, Loading } from "./common";
import { StrategyPicker } from "./StrategyPicker";
import {
  combinationPath,
  strategyRole,
  withStrategyReturn,
} from "../strategies";

const empty = (): CombinationDefinition => ({
  name: "",
  kind: "custom",
  strategy_id: null,
  parameters: {},
  members: [],
  buy_rule: "all",
  sell_rule: "any",
});

export function Combinations({
  navigate,
  returnTo,
  listReturnTo = "/strategies",
  editId,
  embedded = false,
  active: tabActive = true,
}: {
  navigate: (path: string) => void;
  embedded?: boolean;
  active?: boolean;
  returnTo?: string | null;
  listReturnTo?: string;
  editId?: string | null;
}) {
  const query = useQuery(async (signal) => {
    const [combinations, catalog] = await Promise.all([
      api.combinations(signal),
      request<StrategyCatalog>("/strategies", { signal }),
    ]);
    const strategies = await strategyDefinitions(
      catalog.items,
      strategyReferences(combinations),
      signal,
      catalog.aliases,
    );
    return {
      combinations,
      strategies,
      catalog: canonicalStrategies(catalog.items),
    };
  }, []);
  useRefreshOnActivate(tabActive, query.retry);
  const reference = useQuery(
    async (signal) => {
      const match = returnTo?.match(/^\/sessions\/([^/]+)\/runs\/new$/);
      if (!match) return undefined;
      const session = await request<Session>(`/sessions/${match[1]}`, {
        signal,
      });
      return request<Dataset>(
        `/datasets/${encodeURIComponent(session.dataset_id)}`,
        { signal },
      );
    },
    [returnTo],
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [draft, setDraft] = useState<CombinationDefinition>(empty);
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const sourceActivity = useSourceActivity();
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!tabActive) {
      setPickerOpen(false);
    }
  }, [tabActive]);
  const active = useRef<AbortController>();
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => active.current?.abort(), []);
  const strategies = query.data?.strategies ?? [];
  const compatible = strategies.filter((s) => s.combinable);
  const presets = strategies.filter(
    (s) =>
      s.category === "combination" &&
      (query.data?.catalog.some((item) => item.id === s.id) ||
        (editing && draft.strategy_id === s.id)),
  );
  const loadedEdit = useRef<string>();
  useEffect(() => {
    if (tabActive && !editId && loadedEdit.current) {
      loadedEdit.current = undefined;
      reset();
      setNotice("");
      return;
    }
    if (!editId || !query.data || loadedEdit.current === editId) return;
    loadedEdit.current = editId;
    const combination = query.data.combinations.find(
      (item) => item.id === editId,
    );
    if (!combination) {
      setError(
        new Error("A combinação selecionada não está disponível para edição."),
      );
      return;
    }
    if (combination.kind === "strategy") {
      navigate(combinationPath(combination.id));
      return;
    }
    const { id, ...definition } = combination;
    setEditing(id);
    setDraft(structuredClone(definition));
    setError(undefined);
    setNotice("");
    nameInput.current?.focus();
  }, [editId, query.data, tabActive]);
  const importable = (query.data?.combinations ?? []).filter(
    (combination) => combination.kind === "custom",
  );
  function importMembers(id: string) {
    const source = importable.find((combination) => combination.id === id);
    if (!source) return;
    setError(undefined);
    setNotice("");
    if (
      source.members.some((member) =>
        member.combination
          ? !compositionCompatible(member.combination, strategies)
          : !compatible.some((s) => s.id === member.strategy_id),
      )
    ) {
      setError(
        new Error(
          "Esta combinação contém estratégias indisponíveis ou incompatíveis. Nenhuma estratégia foi importada.",
        ),
      );
      return;
    }
    const ids = new Set(draft.members.map(memberKey));
    const additions = source.members.filter((member) => {
      if (ids.has(memberKey(member))) return false;
      ids.add(memberKey(member));
      return true;
    });
    if (draft.members.length + additions.length > 8) {
      setError(
        new Error(
          "A importação ultrapassaria o limite de 8 estratégias. Remova estratégias antes de tentar novamente. Nenhuma estratégia foi importada.",
        ),
      );
      return;
    }
    if (
      gridCount({ ...draft, members: [...draft.members, ...additions] }) > 1
    ) {
      setError(new Error(gridCombinationError));
      return;
    }
    setDraft({
      ...draft,
      members: [...draft.members, ...structuredClone(additions)],
    });
    const skipped = source.members.length - additions.length;
    setNotice(
      `${additions.length} estratégia(s) importada(s) de “${source.name}”.${skipped ? ` ${skipped} repetida(s) ignorada(s); os parâmetros já presentes no formulário foram mantidos.` : ""} As regras de compra e venda do formulário foram mantidas. A combinação de origem permanece inalterada.`,
    );
  }
  function addMembers(additions: CombinationMember[]): string | undefined {
    if (draft.members.length + additions.length > 8)
      return "O limite é de 8 membros. Remova um componente para adicionar outro.";
    if (gridCount({ ...draft, members: [...draft.members, ...additions] }) > 1)
      return gridCombinationError;
    const keys = new Set(draft.members.map(memberKey));
    for (const member of additions) {
      if (keys.has(memberKey(member)))
        return "Uma das opções já foi adicionada.";
      keys.add(memberKey(member));
      if (
        member.combination
          ? !compositionCompatible(member.combination, strategies, 2)
          : !compatible.some((strategy) => strategy.id === member.strategy_id)
      )
        return "Uma das opções está indisponível ou excede o limite de agrupamento.";
    }
    function leaves(members: CombinationMember[]): number {
      return members.reduce(
        (total, member) =>
          total +
          (member.combination?.kind === "custom"
            ? leaves(member.combination.members)
            : 1),
        0,
      );
    }
    if (leaves([...draft.members, ...additions]) > 64)
      return "Esta seleção ultrapassa o limite de 64 estratégias nos grupos.";
    setDraft({
      ...draft,
      members: appendCombinationMembers(draft.members, additions, strategies),
    });
    setError(undefined);
    setNotice(
      `${additions.length} componente(s) adicionado(s). Configure os parâmetros no formulário abaixo.`,
    );
  }
  function recipe(strategy: Strategy | undefined) {
    if (!strategy?.components?.length) return null;
    return (
      <ul aria-label={`Componentes de ${strategy.name}`}>
        {strategy.components.map((component) => (
          <li key={component.strategy_id}>
            {strategies.find((item) => item.id === component.strategy_id)
              ?.name ?? component.strategy_id}
            {" · "}
            {component.role === "filter"
              ? "Filtro de compra"
              : component.role === "exit"
                ? "Saída"
                : "Sinal"}
          </li>
        ))}
      </ul>
    );
  }
  function reset() {
    setDraft(empty());
    setEditing(undefined);
    setError(undefined);
  }
  function parameterFields(
    strategy: Strategy | undefined,
    values: Record<string, string | number>,
    change: (key: string, value: string, filename?: string) => void,
  ) {
    return (
      strategy && (
        <div className="field-grid">
          {Object.entries(strategy.parameters_schema.properties).map(
            ([key, schema]) => {
              const FieldLabel =
                schema.contentMediaType === "application/json"
                  ? "div"
                  : "label";
              return (
                <FieldLabel key={key}>
                  {schema.contentMediaType !== "application/json" &&
                    parameterLabel(key, strategy)}
                  {schema.enum ? (
                    <ParameterSelect
                      label={parameterLabel(key, strategy)}
                      schema={schema}
                      value={String(
                        values[key] ??
                          strategy.defaults[key] ??
                          schema.default ??
                          "",
                      )}
                      onChange={(value) => change(key, value)}
                    />
                  ) : schema.contentMediaType === "application/json" ? (
                    <JsonParameterInput
                      key={strategy.id}
                      inputId={`combination-preset-${key}`}
                      label={parameterLabel(key, strategy)}
                      filename={draft.auxiliary_filename}
                      schema={schema}
                      value={String(
                        values[key] ?? strategy.defaults[key] ?? "[]",
                      )}
                      onChange={(value, filename) =>
                        change(key, value, filename)
                      }
                    />
                  ) : (
                    <input
                      required
                      inputMode={
                        schema.type === "integer" ? "numeric" : "decimal"
                      }
                      value={String(
                        values[key] ??
                          strategy.defaults[key] ??
                          schema.default ??
                          "",
                      )}
                      onChange={(e) => change(key, e.target.value)}
                    />
                  )}
                  <small className="muted">
                    {schema.description ??
                      (schema.type === "integer"
                        ? "Inteiro"
                        : schema.contentMediaType
                          ? "Dados auxiliares JSON específicos do dataset"
                          : "Decimal")}
                  </small>
                </FieldLabel>
              );
            },
          )}
        </div>
      )
    );
  }
  function normalized(
    strategyId: string,
    values: Record<string, string | number>,
  ) {
    const strategy = strategies.find((s) => s.id === strategyId);
    if (!strategy) throw new Error("Selecione uma estratégia disponível.");
    return Object.fromEntries(
      Object.entries(strategy.parameters_schema.properties).map(
        ([key, schema]) => [
          key,
          parameterValue(
            String(
              values[key] ?? strategy.defaults[key] ?? schema.default ?? "",
            ),
            schema,
          ),
        ],
      ),
    );
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || sourceActivity.busy) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(undefined);
    setNotice("");
    try {
      const body = {
        ...draft,
        name: draft.name.trim(),
        parameters:
          draft.kind === "preset"
            ? normalized(draft.strategy_id ?? "", draft.parameters)
            : {},
        members:
          draft.kind === "custom"
            ? draft.members.map((member) => ({
                ...member,
                parameters: member.combination
                  ? {}
                  : normalized(member.strategy_id, member.parameters),
              }))
            : [],
      };
      if (!body.name) throw new Error("Informe o nome da combinação.");
      if (body.kind === "custom" && body.members.length < 2)
        throw new Error("Selecione pelo menos duas estratégias.");
      if (gridCount(body) > 1) throw new Error(gridCombinationError);
      const saved = await api.saveCombination(body, editing, controller.signal);
      if (controller.signal.aborted) return;
      reset();
      setNotice(`Combinação “${saved.name}” salva.`);
      query.retry();
      if (returnTo?.startsWith("/sessions/") && returnTo.endsWith("/runs/new"))
        navigate(`${returnTo}?combination=${encodeURIComponent(saved.id)}`);
      else if (editing)
        navigate(withStrategyReturn(combinationPath(saved.id), listReturnTo));
    } catch (err) {
      if (!controller.signal.aborted) setError(err);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <>
      {!embedded && (
        <header>
          <div>
            <h1>Combinações</h1>
            <p className="muted">
              Cadastre estratégias e parâmetros para reutilizar em novos
              processamentos.
            </p>
          </div>
        </header>
      )}
      {notice && (
        <p role="status" className="accent">
          {notice}
        </p>
      )}
      {query.loading ? (
        <Loading />
      ) : query.error ? (
        <ErrorNotice error={query.error} retry={query.retry} />
      ) : (
        <div>
          <form className="panel form" onSubmit={save}>
            <h2>{editing ? "Editar combinação" : "Nova combinação"}</h2>
            <fieldset
              disabled={busy || sourceActivity.busy}
              className="combination-fields"
              onInvalid={(event) => {
                const details = (event.target as HTMLElement).closest(
                  "details",
                );
                if (details) details.open = true;
              }}
            >
              <label>
                Nome da combinação
                <input
                  ref={nameInput}
                  required
                  maxLength={200}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <label>
                Tipo de combinação
                <select
                  value={draft.kind}
                  onChange={(e) => {
                    const kind = e.target
                      .value as CombinationDefinition["kind"];
                    setDraft({
                      ...empty(),
                      name: draft.name,
                      kind,
                      strategy_id:
                        kind === "preset" ? (presets[0]?.id ?? null) : null,
                    });
                    setError(undefined);
                  }}
                >
                  <option value="custom">Combinação livre</option>
                  <option value="preset">
                    Configuração de combinação existente
                  </option>
                </select>
              </label>
              {draft.kind === "custom" ? (
                <>
                  <p className="muted">
                    Combine de 2 a 8 sinais, filtros, saídas ou combinações.
                    Preencha os parâmetros no formulário único e escolha suas
                    regras de compra e venda.
                  </p>
                  <div className="field-grid">
                    {(["buy_rule", "sell_rule"] as const).map((key) => (
                      <label key={key}>
                        {key === "buy_rule"
                          ? "Regra de compra"
                          : "Regra de venda"}
                        <select
                          value={draft[key]}
                          onChange={(e) =>
                            setDraft({ ...draft, [key]: e.target.value })
                          }
                        >
                          <option value="all">{ruleLabel("all")}</option>
                          <option value="any">{ruleLabel("any")}</option>
                        </select>
                      </label>
                    ))}
                  </div>
                  <details className="combination-help">
                    <summary>
                      <Icon name="details" />
                      Como as regras são aplicadas
                    </summary>
                    <p className="muted">
                      Todos os filtros devem permitir a compra, inclusive na
                      regra “Qualquer uma”. Os sinais precisam ocorrer no mesmo
                      candle, após o aquecimento de todos os componentes. Venda
                      tem prioridade em conflitos. Stops seguem a regra de venda
                      escolhida, com execução na próxima abertura.
                    </p>
                    <p className="muted">
                      Com Grid Trading ou Grid + ADX + ATR, use somente uma
                      grade em toda a combinação, incluindo grupos internos. A
                      grade mantém preços limite e tamanho das ordens; filtros
                      controlam as compras. Saídas a mercado não herdam limites
                      da grade. Stops e desativação da própria grade têm
                      prioridade sobre a regra de venda e o aquecimento dos
                      demais componentes. Para reproduzir Grid + ADX + ATR com
                      componentes individuais, selecione o modo de espaçamento
                      “Por ATR” em Grid Trading e a ação “Desativar grade” no
                      Regime de grade ADX.
                    </p>
                    <p className="muted">
                      Grupos preservam suas regras e parâmetros em uma cópia:
                      editar ou excluir a origem não altera esta combinação. São
                      permitidos até 4 níveis de grupos e 64 estratégias no
                      total. Estratégias com dados externos e DCA exigem
                      políticas próprias e não estão disponíveis nesta
                      modalidade Spot.
                    </p>
                  </details>
                  <section
                    className="combination-builder"
                    aria-labelledby="combination-members-title"
                  >
                    <div className="combination-builder-header">
                      <div>
                        <h3 id="combination-members-title" tabIndex={-1}>
                          Componentes da combinação
                        </h3>
                        <span className="muted">
                          {draft.members.length} de 8 adicionados
                        </span>
                      </div>
                      <button
                        type="button"
                        className="primary"
                        aria-haspopup="dialog"
                        disabled={draft.members.length >= 8}
                        onClick={() => setPickerOpen(true)}
                      >
                        <Icon name="add" />
                        Adicionar estratégia
                      </button>
                    </div>
                    {!draft.members.length && (
                      <div className="combination-builder-empty">
                        <strong>Comece pelos sinais da sua estratégia</strong>
                        <p className="muted">
                          Adicione os componentes e depois refine as entradas
                          com filtros e saídas.
                        </p>
                      </div>
                    )}
                    {draft.members.map((member, index) => {
                      const strategy = strategies.find(
                        (s) => s.id === member.strategy_id,
                      );
                      const name =
                        member.combination?.name ??
                        strategy?.name ??
                        member.strategy_id;
                      return (
                        <section
                          className="combination-member member-card"
                          key={`${member.strategy_id}-${index}`}
                          aria-label={`Componente ${index + 1}: ${name}`}
                        >
                          <div className="member-card-header">
                            <div>
                              <span className="member-role">
                                {member.combination
                                  ? member.combination.kind === "strategy"
                                    ? "Configuração personalizada"
                                    : "Combinação cadastrada"
                                  : strategyRole(strategy)}
                              </span>
                              <h3>{name}</h3>
                            </div>
                            <IconButton
                              type="button"
                              className="member-remove"
                              aria-label={`Remover ${name}`}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  members: draft.members.filter(
                                    (_, i) => i !== index,
                                  ),
                                })
                              }
                              label="Remover"
                              icon="delete"
                            />
                          </div>
                          <p className="muted">
                            {member.combination
                              ? "Grupo com regras e parâmetros preservados. Alterações na origem não modificam esta cópia."
                              : strategy?.rules}
                          </p>
                          <details className="member-config">
                            <summary
                              className="icon-button details-toggle"
                              aria-label={`Detalhes de ${name}`}
                              title={`Expandir ou recolher ${member.combination ? "configuração" : "detalhes"} de ${name}`}
                            >
                              <Icon name="expand" standalone />
                            </summary>
                            <ListDetails
                              title={`Informações de ${name}`}
                              identifier={member.strategy_id}
                            >
                              {member.combination ? (
                                <CombinationSummary
                                  combination={member.combination}
                                  strategies={strategies}
                                />
                              ) : (
                                <>
                                  <p className="muted member-identifier">
                                    Identificador: {member.strategy_id}
                                  </p>
                                  {recipe(strategy)}
                                </>
                              )}
                            </ListDetails>
                          </details>
                        </section>
                      );
                    })}
                    {draft.members.length >= 8 && (
                      <p className="muted">
                        Limite de 8 membros atingido. Remova um componente para
                        adicionar outro.
                      </p>
                    )}
                  </section>
                  <RunCombinationParameters
                    definition={draft}
                    strategies={strategies}
                    onChange={setDraft}
                    path="combination"
                    dataset={reference.data}
                    onSourceBusyChange={sourceActivity.onBusyChange}
                  />
                  <details className="combination-import">
                    <summary>
                      <Icon name="import" />
                      Importar componentes de uma combinação
                    </summary>
                    <p className="muted" id="combination-import-help">
                      Copia componentes e parâmetros, mantendo as regras deste
                      formulário. Componentes repetidos mantêm os parâmetros já
                      preenchidos. Para preservar também as regras da origem,
                      use “Adicionar estratégia” e escolha “Combinações
                      cadastradas”.
                    </p>
                    <label>
                      Importar estratégias de uma combinação
                      <select
                        value=""
                        disabled={!importable.length}
                        aria-describedby="combination-import-help"
                        onChange={(e) => importMembers(e.target.value)}
                      >
                        <option value="">Selecione uma combinação salva</option>
                        {importable.map((combination) => (
                          <option key={combination.id} value={combination.id}>
                            {combination.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </details>
                </>
              ) : (
                <>
                  <label>
                    Combinação publicada
                    <select
                      required
                      value={draft.strategy_id ?? ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          strategy_id: e.target.value,
                          parameters: {},
                          auxiliary_filename: undefined,
                        })
                      }
                    >
                      <option value="">Selecione uma combinação</option>
                      {presets.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} · {s.id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="muted">
                    {strategies.find((s) => s.id === draft.strategy_id)?.rules}
                  </p>
                  {recipe(strategies.find((s) => s.id === draft.strategy_id))}
                  {parameterFields(
                    strategies.find((s) => s.id === draft.strategy_id),
                    draft.parameters,
                    (key, value, filename) =>
                      setDraft({
                        ...draft,
                        ...(key === "auxiliary_json"
                          ? { auxiliary_filename: filename }
                          : {}),
                        parameters: { ...draft.parameters, [key]: value },
                      }),
                  )}
                </>
              )}
            </fieldset>
            {error != null && <ErrorNotice error={error} />}
            <footer className="actions">
              <button type="button" disabled={busy} onClick={reset}>
                <Icon name="clear" />
                Limpar formulário
              </button>
              <button
                className="primary"
                disabled={busy || sourceActivity.busy}
              >
                <Icon name={busy ? "loading" : "save"} spin={busy} />
                {busy ? "Salvando…" : "Salvar combinação"}
              </button>
            </footer>
          </form>
        </div>
      )}
      {pickerOpen && (
        <StrategyPicker
          strategies={query.data?.catalog ?? []}
          combinations={query.data?.combinations ?? []}
          members={draft.members}
          editingId={editing}
          onClose={() => setPickerOpen(false)}
          onAdd={addMembers}
        />
      )}
    </>
  );
}
