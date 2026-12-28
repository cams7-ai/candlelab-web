import type { Dataset, Session } from "../types";
import { datasetName, format, rateToPercent, utc } from "../utils";
import { ListDetails } from "./ListDetails";
import { DetailIdentifiers } from "./DetailIdentifiers";

export function SessionListDetails({
  session,
  dataset,
  runCount,
  headingId,
}: {
  session: Session;
  dataset?: Dataset;
  runCount: number;
  headingId: string;
}) {
  const fields: [string, string | number][] = [
    ["Caixa inicial", `${format(session.initial_cash)} USDT`],
    ["Taxa por operação", `${format(rateToPercent(session.fee_rate))}%`],
    ["Processamentos vinculados", runCount],
  ];
  const identifiers: [string, string][] = [
    ["Identificador da sessão", session.id],
    ["Identificador dos candles", session.dataset_id],
  ];
  if (dataset) {
    fields.push(
      ["Par de negociação", `${dataset.base_asset}/${dataset.quote_asset}`],
      ["Intervalo dos candles", dataset.interval],
      ["Quantidade de candles", dataset.candle_count.toLocaleString("pt-BR")],
      [
        "Período (UTC)",
        `${utc(dataset.first_open_time_ms)} — ${utc(dataset.last_open_time_ms)}`,
      ],
      ["Origem dos candles", dataset.source],
    );
    identifiers.push(
      ["Nome dos candles", datasetName(dataset)],
      ["Hash do conteúdo", dataset.content_hash],
    );
  }
  return (
    <ListDetails
      title={`Detalhes de ${session.name}`}
      subtitle={
        dataset
          ? `${dataset.base_asset}/${dataset.quote_asset} · ${dataset.interval}`
          : "Dados dos candles indisponíveis"
      }
      identifier={session.id}
      headingId={headingId}
    >
      <dl className="session-detail-fields">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <DetailIdentifiers
        entries={identifiers}
        className="session-detail-fields"
      />
    </ListDetails>
  );
}
