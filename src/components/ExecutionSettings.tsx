import { defaultExecution, type ExecutionProfile } from "../execution";
import { useDatasets } from "../datasetQueries";
import { datasetName } from "../utils";
export function ExecutionSettings({
  value,
  onChange,
  quarterly,
  onQuarterly,
  disabled,
  symbol,
  secondaryEnabled = false,
  secondaryFast = false,
}: {
  value?: ExecutionProfile;
  onChange: (value?: ExecutionProfile) => void;
  quarterly: boolean;
  onQuarterly: (value: boolean) => void;
  disabled: boolean;
  symbol: string;
  secondaryEnabled?: boolean;
  secondaryFast?: boolean;
}) {
  const datasets = useDatasets();
  const fields = {
    slippage_bps: "Slippage comum (bps)",
    min_notional: "Nocional mínimo comum (USDT)",
    allocation_pct: "Orçamento por entrada (%)",
    stop_loss_pct: "Stop comum (%) — 0 desativa",
    take_profit_pct: "Alvo comum (%) — 0 desativa",
  } as const;
  return (
    <fieldset disabled={disabled}>
      <legend>Contrato de execução</legend>
      <label className="toggle">
        <input
          type="checkbox"
          aria-label="Usar contrato comum de execução Spot"
          checked={!!value}
          onChange={(e) => {
            onChange(e.target.checked ? { ...defaultExecution } : undefined);
          }}
        />
        Usar custos e proteções comuns
      </label>
      {value && (
        <>
          {secondaryEnabled ? (
            <p className="muted">
              UNIFORM_SPOT@1: aplica os custos, orçamento e proteções abaixo no
              lugar do perfil financeiro específico da estratégia. Ordens
              executam somente nas aberturas{" "}
              {secondaryFast ? "secundárias" : "principais"}. Stop e alvo comuns
              são avaliados nos candles secundários fechados e agendam saída na
              próxima abertura {secondaryFast ? "secundária" : "principal"};
              stop tem prioridade quando ambos são atingidos.
            </p>
          ) : (
            <p className="muted">
              UNIFORM_SPOT@1: aplica os custos e proteções abaixo no lugar do
              perfil financeiro específico da estratégia. Sinais continuam nos
              fechamentos; ordens valem na barra seguinte. Stop tem prioridade
              em ambiguidade; alvo favorável aguarda a próxima barra de
              execução. Execuções atômicas multiativos e confirmações maker
              exigem seus contratos próprios.
            </p>
          )}
          <div className="field-grid">
            {Object.entries(fields).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  aria-label={label}
                  required
                  inputMode="decimal"
                  value={value[key as keyof typeof fields]}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      [key]: e.target.value.replace(",", "."),
                    })
                  }
                />
              </label>
            ))}
            <label>
              Fim da amostra
              <select
                aria-label="Liquidação no contrato comum"
                value={value.end_policy}
                onChange={(e) =>
                  onChange({
                    ...value,
                    end_policy: e.target
                      .value as ExecutionProfile["end_policy"],
                  })
                }
              >
                <option value="liquidate">
                  {secondaryEnabled
                    ? secondaryFast
                      ? "Liquidar na última abertura secundária"
                      : "Liquidar na última abertura principal"
                    : "Liquidar no fechamento final"}
                </option>
                <option value="keep_open">Manter posição aberta</option>
              </select>
            </label>
            <label>
              Intrabarras de execução
              <select
                aria-label="Dataset de intrabarras de execução"
                disabled={secondaryEnabled}
                value={value.intrabar_dataset_id ?? ""}
                onChange={(e) => {
                  const next = { ...value };
                  if (e.target.value) next.intrabar_dataset_id = e.target.value;
                  else delete next.intrabar_dataset_id;
                  onChange(next);
                }}
              >
                <option value="">Usar somente OHLC principal</option>
                {datasets.data
                  ?.filter((d) => d.interval === "1m" && d.symbol === symbol)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {datasetName(d)} · {d.candle_count} minutos
                    </option>
                  ))}
              </select>
            </label>
          </div>
          {datasets.error && (
            <p role="alert">
              Não foi possível carregar intrabarras. O perfil continua
              disponível sem vínculo.
            </p>
          )}
          <p className="muted">
            {secondaryEnabled
              ? "A fonte secundária deve cobrir todo o principal, com OHLC agregado idêntico e volume base compatível. Lacunas são rejeitadas."
              : "A API exige cobertura exata e OHLC agregado idêntico ao principal. Lacunas são rejeitadas. Ambiguidade dentro de cada minuto continua usando a prioridade conservadora do contrato."}
          </p>
        </>
      )}
      <label className="toggle">
        <input
          type="checkbox"
          aria-label="Criar sessões trimestrais independentes"
          checked={quarterly}
          onChange={(e) => onQuarterly(e.target.checked)}
        />
        Separar em trimestres UTC
      </label>
      {quarterly && (
        <p>
          Cria uma sessão por trimestre observado, incluindo recortes parciais
          identificados. Cada sessão reinicia capital, indicadores e carteira;
          {secondaryEnabled
            ? secondaryFast
              ? "liquida a posição na última abertura secundária de cada trimestre."
              : "liquida a posição na última abertura principal de cada trimestre."
            : "liquida a posição no seu fechamento final."}{" "}
          Os resultados são independentes. Fontes auxiliares são recortadas
          automaticamente, inclusive em combinações salvas. Estratégias
          auxiliares usam seu motor nativo; não habilite o contrato comum para
          essas estratégias.
        </p>
      )}
    </fieldset>
  );
}
