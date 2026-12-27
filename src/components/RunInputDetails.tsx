import { useState, type ReactNode } from "react";
import type { Dataset, Run, Session, Strategy } from "../types";
import {
  isAuxiliaryParameter,
  runAuxiliaryFiles,
  runParameterLabel,
  runParameterValue,
  runParameters,
} from "../combinations";
import { isAnalysis } from "../analysis";
import {
  parseSecondarySignals,
  secondaryParameterEntries,
} from "../secondarySignals";
import { datasetName, format, rateToPercent, utc } from "../utils";
import { AnalysisEffectiveParameters } from "./AnalysisEffectiveParameters";
import { AuxiliaryData } from "./AuxiliaryData";
import { DailyLossNotice } from "./DailyLossNotice";
import { IconButton } from "./IconButton";

type Entry = [string, ReactNode];

function Fields({ entries }: { entries: Entry[] }) {
  return (
    <dl className="run-detail-fields">
      {entries.map(([label, value], index) => (
        <div key={`${label}-${index}`}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Identifier({ label, value }: { label: string; value: string }) {
  const [message, setMessage] = useState("");
  return (
    <div>
      <dt>{label}</dt>
      <dd className="run-detail-identifier">
        <code>{value}</code>
        <IconButton
          icon="copy"
          label={`Copiar ${label.toLowerCase()}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setMessage("Copiado.");
            } catch {
              setMessage("Não foi possível copiar. Selecione e copie o texto.");
            }
          }}
        />
        {message && (
          <span className="run-detail-copy-status" role="status">
            {message}
          </span>
        )}
      </dd>
    </div>
  );
}

function capital(value: string) {
  const [whole, fraction] = value.split(".");
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ".") +
    (fraction ? `,${fraction}` : "")
  );
}

const executionLabels: Record<string, string> = {
  contract: "Contrato",
  slippage_bps: "Slippage comum (bps)",
  min_notional: "Nocional mínimo comum (USDT)",
  allocation_pct: "Orçamento por entrada (%)",
  stop_loss_pct: "Stop comum (%) — 0 desativa",
  take_profit_pct: "Alvo comum (%) — 0 desativa",
  end_policy: "Posição no fim da amostra",
  intrabar_dataset_id: "Fonte intrabar",
};

function executionEntries(run: Run): Entry[] {
  if (!run.policy?.execution_profile) return [];
  try {
    const profile: unknown = JSON.parse(run.policy.execution_profile);
    if (!profile || typeof profile !== "object" || Array.isArray(profile))
      throw new Error();
    return Object.entries(profile).map(([key, value]) => [
      executionLabels[key] ?? key,
      value === "keep_open"
        ? "Manter posição"
        : value === "liquidate"
          ? "Liquidar posição"
          : value == null
            ? "Não informado"
            : key === "intrabar_dataset_id"
              ? String(value)
              : format(String(value)),
    ]);
  } catch {
    return [
      [
        "Perfil de execução",
        "Configuração registrada em formato indisponível.",
      ],
    ];
  }
}

/** Read the saved row's inputs independently of the run selected in the chart. */
export function RunInputDetails({
  run,
  session,
  dataset,
  strategies,
}: {
  run: Run;
  session: Session;
  dataset: Dataset;
  strategies: Strategy[];
}) {
  const secondary = parseSecondarySignals(run.policy?.secondary_signals);
  const secondaryEntries: Entry[] = secondaryParameterEntries(run, {
    includeDatasetId: false,
  }).filter(([label]) => !secondary || label !== "Filtros de entrada");
  if (secondary) {
    secondaryEntries.push(
      secondary.trend_filter === false
        ? ["Filtro de tendência do principal", "Desativado"]
        : [
            "Período do contexto (candles principais)",
            secondary.context_period,
          ],
      secondary.confirmation_filter === false
        ? ["Filtro de confirmação", "Desativado"]
        : ["Candles de confirmação", secondary.confirmations],
      secondary.body_filter === false
        ? ["Filtro de corpo mínimo", "Desativado"]
        : ["Corpo mínimo / amplitude", format(secondary.min_body_ratio)],
      secondary.cooldown_filter === false
        ? ["Pausa entre entradas", "Desativado"]
        : ["Candles de pausa", secondary.cooldown_bars],
    );
  }
  const execution = executionEntries(run);
  const identifiers: [string, string][] = [
    ["Identificador do processamento", run.id],
    [
      "Identificador dos candles principais",
      run.dataset_snapshot?.id ?? dataset.id,
    ],
    [
      "Nome dos candles principais",
      run.dataset_snapshot?.name ?? datasetName(dataset),
    ],
  ];
  if (run.policy?.secondary_dataset_id)
    identifiers.push([
      "Identificador dos candles secundários",
      run.policy.secondary_dataset_id,
    ]);
  const intrabar = execution.find(([label]) => label === "Fonte intrabar");
  if (intrabar && typeof intrabar[1] === "string")
    identifiers.push(["Fonte intrabar", intrabar[1]]);
  const executionFields = execution.filter(
    ([label]) => label !== "Fonte intrabar",
  );
  return (
    <div className="run-input-details">
      <section aria-label="Contexto do processamento">
        <h3>Contexto do processamento</h3>
        <Fields
          entries={[
            ["Estratégia / versão", run.strategy_id],
            [
              "Candles principais",
              `${dataset.base_asset}/${dataset.quote_asset}`,
            ],
            [
              "Intervalo principal",
              run.dataset_snapshot?.interval ?? dataset.interval,
            ],
            [
              "Período (UTC)",
              <span className="run-detail-period">
                <time
                  dateTime={new Date(dataset.first_open_time_ms).toISOString()}
                >
                  {utc(dataset.first_open_time_ms).replace(" UTC", "")}
                </time>
                {" — "}
                <time
                  dateTime={new Date(dataset.last_open_time_ms).toISOString()}
                >
                  {utc(dataset.last_open_time_ms).replace(" UTC", "")}
                </time>
              </span>,
            ],
            ["Capital inicial", `${capital(session.initial_cash)} USDT`],
            [
              "Taxa por operação",
              `${format(rateToPercent(session.fee_rate))}%`,
            ],
          ]}
        />
      </section>
      <section aria-label="Parâmetros de entrada">
        <h3>Parâmetros de entrada</h3>
        {isAnalysis(run) ? (
          <AnalysisEffectiveParameters run={run} />
        ) : (
          <Fields
            entries={[
              ...runAuxiliaryFiles(run),
              ...runParameters(run).map(
                ([key, value]): Entry => [
                  isAuxiliaryParameter(key)
                    ? "Observações auxiliares"
                    : runParameterLabel(run, key, strategies),
                  isAuxiliaryParameter(key) ? (
                    <AuxiliaryData value={value} summaryOnly />
                  ) : (
                    format(runParameterValue(run, key, value, strategies))
                  ),
                ],
              ),
            ]}
          />
        )}
        {runParameters(run).some(([key]) => key === "daily_loss_pct") && (
          <DailyLossNotice />
        )}
      </section>
      {!!secondaryEntries.length && (
        <section aria-label="Candles secundários e filtros de entrada">
          <h3>Candles secundários e filtros de entrada</h3>
          <Fields entries={secondaryEntries} />
        </section>
      )}
      {!!executionFields.length && (
        <section aria-label="Contrato comum de execução">
          <h3>Contrato comum de execução</h3>
          <Fields entries={executionFields} />
        </section>
      )}
      <details className="run-detail-identifiers">
        <summary>Identificadores</summary>
        <dl className="run-detail-fields">
          {identifiers.map(([label, value]) => (
            <Identifier key={`${label}-${value}`} label={label} value={value} />
          ))}
        </dl>
      </details>
    </div>
  );
}
