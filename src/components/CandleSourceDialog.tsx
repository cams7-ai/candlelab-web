import { useState } from "react";
import { SourceDialog } from "./SourceDialog";
import type { Dataset } from "../types";
import { coversSource, type SourceRequirement } from "../indicatorSources";
import { CandleAcquisitionForm } from "./CandleAcquisitionForm";
import { Icon } from "./Icon";
import { utc } from "../utils";

export function CandleSourceDialog({
  requirement,
  onComplete,
  onClose,
  existingDatasets,
}: {
  requirement: SourceRequirement;
  onComplete: (source: Dataset, reused?: boolean) => void;
  existingDatasets?: Dataset[];
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"binance" | "json">("binance");
  const range = requirement;
  return (
    <SourceDialog
      title={
        <>
          <Icon name="download" />
          Carregar fonte de {requirement.interval}
        </>
      }
      description={
        <>
          Fonte auxiliar de {requirement.interval} de {requirement.symbol}.{" "}
          {requirement.description} Após carregar, os dados serão vinculados a
          este indicador.
        </>
      }
      busy={busy}
      onClose={onClose}
      closeLabel="Fechar carregamento de fonte"
      className=""
      tabRole="tablist"
      tabGroupLabel="Origem da fonte auxiliar"
      tabs={[
        {
          id: "binance",
          label: (
            <>
              <Icon name="download" />
              Buscar na Binance
            </>
          ),
        },
        {
          id: "json",
          label: (
            <>
              <Icon name="upload" />
              Enviar JSON
            </>
          ),
        },
      ]}
      activeTab={mode}
      onTabChange={(value) => setMode(value as "binance" | "json")}
      footer={
        <button type="button" disabled={busy} onClick={onClose}>
          Cancelar
        </button>
      }
    >
      {mode === "json" && (
        <p className="binance-source-coverage muted">
          Envie candles reais de {requirement.interval} de {requirement.symbol},
          cobrindo de {utc(range.start)} até {utc(range.end)} (abertura do
          último candle, UTC), sem lacunas.
        </p>
      )}
      <CandleAcquisitionForm
        mode={mode}
        lockPeriod
        existingDatasets={existingDatasets}
        preset={{
          symbol: requirement.symbol,
          interval: requirement.interval,
          start: new Date(range.start).toISOString().slice(0, 19),
          end: new Date(range.end).toISOString().slice(0, 19),
        }}
        onBusyChange={setBusy}
        onComplete={(source, reused) => {
          if (!coversSource(source, requirement))
            throw new Error(
              mode === "json"
                ? "Os dados importados não cobrem o ativo, intervalo e período necessários. Envie um arquivo com a cobertura completa; a fonte ainda não foi vinculada."
                : "Os dados retornados não cobrem o ativo, intervalo e período necessários. Tente novamente ou carregue uma fonte com a cobertura completa; a fonte ainda não foi vinculada.",
            );
          onComplete(source, reused);
        }}
      />
    </SourceDialog>
  );
}
