import { useEffect, useState } from "react";
import {
  changeSpotCollection,
  spotCollection,
  spotCoverage,
  type SpotCollection,
  type SpotCoverage,
  type SpotMode,
} from "../externalSourceApi";
import type { Dataset } from "../types";
import { utc } from "../utils";

export function SpotCollectionControls({
  dataset,
  mode,
  onCoverageChange,
}: {
  dataset: Dataset;
  mode: SpotMode;
  onCoverageChange: (available: boolean) => void;
}) {
  const [collection, setCollection] = useState<SpotCollection>();
  const [coverage, setCoverage] = useState<SpotCoverage>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCoverageChange(false);
    setCoverage(undefined);
    setCollection(undefined);
    async function refresh() {
      setLoading(true);
      try {
        const [current, available] = await Promise.all([
          spotCollection(dataset.symbol, mode, controller.signal),
          spotCoverage(dataset.id, mode, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setCollection(current);
        setCoverage(available);
        setError("");
        onCoverageChange(available.required > 0 && available.missing === 0);
        if (["RUNNING", "STOPPING"].includes(current.status))
          timer = setTimeout(refresh, 3000);
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Falha ao consultar a coleta.",
          );
          onCoverageChange(false);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [dataset.id, dataset.symbol, mode, revision, onCoverageChange]);
  const active =
    collection?.status === "RUNNING" || collection?.status === "STOPPING";
  const [changing, setChanging] = useState(false);
  const [operation, setOperation] = useState<AbortController>();
  useEffect(() => () => operation?.abort(), [operation]);
  async function change(stop: boolean) {
    const controller = new AbortController();
    setOperation(controller);
    setChanging(true);
    setError("");
    try {
      await changeSpotCollection(dataset.symbol, mode, stop, controller.signal);
      if (!controller.signal.aborted) setRevision((value) => value + 1);
    } catch (err) {
      if (!controller.signal.aborted)
        setError(
          err instanceof Error ? err.message : "Falha ao alterar a coleta.",
        );
    } finally {
      if (!controller.signal.aborted) setChanging(false);
    }
  }
  return (
    <section aria-label="Coleta de observações Spot">
      <p>
        As observações são registradas nas próximas aberturas de minuto e podem
        ser usadas em sessões de 1m, 5m ou 1h. A coleta tem aquecimento de 60
        segundos e continua por até 3 minutos, mesmo ao fechar o modal.
      </p>
      <p className="muted">
        Fluxo: volume comprador menos vendedor, dividido pelo volume total dos
        60 segundos anteriores. Capacidade: menor quantidade no melhor bid e
        ask, como estimativa de liquidez.
      </p>
      {coverage && (
        <p role="status">
          Cobertura da sessão: {coverage.available} de {coverage.required}{" "}
          aberturas.
        </p>
      )}
      {coverage?.first_missing_open_time_ms != null && (
        <p className="muted">
          Primeira abertura sem observação:{" "}
          {utc(coverage.first_missing_open_time_ms)}. A coleta atual não
          recupera o livro histórico.
        </p>
      )}
      {active && (
        <p role="status">
          Coleta ativa · {collection?.observation_count ?? 0} observações
          registradas.
        </p>
      )}
      {collection?.status === "COMPLETED" && (
        <p role="status">
          Coleta concluída · {collection.observation_count} observações
          registradas.
        </p>
      )}
      {collection?.status === "STOPPED" && (
        <p role="status">
          Coleta interrompida. As observações já registradas foram preservadas.
        </p>
      )}
      {collection?.error && <p role="alert">{collection.error}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button
          type="button"
          disabled={loading || changing || collection?.status === "STOPPING"}
          onClick={() => void change(Boolean(active))}
        >
          {active ? "Interromper coleta" : "Iniciar coleta (3 minutos)"}
        </button>
        <button
          type="button"
          disabled={loading || changing}
          onClick={() => setRevision((value) => value + 1)}
        >
          Atualizar cobertura
        </button>
      </div>
    </section>
  );
}
