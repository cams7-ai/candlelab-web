import { compatibleSecondaryIntervals } from "../candleIntervals";
import { DatasetMetadata } from "./DatasetMetadata";
import { loadVisualSources, visualSourcesPath } from "../datasetSources";
import { useEffect, useRef, useState } from "react";
import { allPages, request } from "../api";
import { useQuery } from "../hooks";
import type { Dataset, Instrument } from "../types";
import { datasetName } from "../utils";
import { visualIntervals } from "../visualCandles";
import { CandleAcquisitionForm } from "./CandleAcquisitionForm";
import { DatasetCard, Empty, ErrorNotice, Loading } from "./common";
import { DeleteConfirmationDialog } from "./DeleteConfirmationDialog";
import { Icon } from "./Icon";

type Usage = {
  reused?: boolean | null;
  unlink_only?: boolean;
  shared?: boolean;
  runs: { id: string; session_id: string; status: string }[];
  primary_sessions: { id: string; name: string }[];
};

export function EditCandles({ id }: { id: string }) {
  const [revision, setRevision] = useState(0);
  const [interval, setInterval] = useState("");
  const [mode, setMode] = useState<"binance" | "json">("binance");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<Dataset>();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<unknown>();
  const [notice, setNotice] = useState("");
  const active = useRef<AbortController>();
  useEffect(() => () => active.current?.abort(), []);
  const path = visualSourcesPath(id);
  const query = useQuery(
    async (signal) => {
      const [main, sources, datasets, catalog] = await Promise.all([
        request<Dataset>(`/datasets/${encodeURIComponent(id)}`, { signal }),
        loadVisualSources(id, signal),
        allPages<Dataset>("/datasets", signal, (source) => source.id),
        request<{ items: Instrument[] }>("/instruments", { signal }),
      ]);
      const usage = Object.fromEntries(
        await Promise.all(
          sources.map(
            async (source) =>
              [
                source.id,
                await request<Usage>(
                  `${path}/${encodeURIComponent(source.id)}/usage`,
                  { signal },
                ),
              ] as const,
          ),
        ),
      );
      return { main, sources, datasets, catalog, usage };
    },
    [id, revision],
  );

  async function remove() {
    if (!target || deleting) return;
    const controller = new AbortController();
    active.current = controller;
    setDeleting(true);
    setError(undefined);
    try {
      await request(`${path}/${encodeURIComponent(target.id)}`, {
        method: "DELETE",
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setInterval(target.interval);
      setAdding(false);
      setTarget(undefined);
      setNotice(
        query.data?.usage[target.id]?.unlink_only
          ? "Vínculo secundário removido. O conjunto e seus candles foram preservados."
          : "Conjunto secundário e seus candles excluídos.",
      );
      setRevision((value) => value + 1);
    } catch (error) {
      if (!controller.signal.aborted) setError(error);
    } finally {
      if (!controller.signal.aborted) setDeleting(false);
    }
  }

  const data = query.data;
  const sources = data?.sources ?? [];
  const main = data?.main;
  const duration = visualIntervals[main?.interval ?? ""];
  const instrument = data?.catalog.items.find(
    (item) => item.symbol === main?.symbol,
  );
  const compatibleIntervals = compatibleSecondaryIntervals(
    duration,
    instrument?.intervals ?? [],
  );
  const intervals = compatibleIntervals.filter(
    (value) => !data?.sources.some((source) => source.interval === value),
  );
  const actualInterval = intervals.includes(interval)
    ? interval
    : (intervals[0] ?? "");

  return (
    <>
      <header>
        <div>
          <a
            className="breadcrumb"
            href="#/candles"
            aria-label="Voltar para Candles"
          >
            <Icon name="back" />
            Candles
          </a>
          <h1>Editar candles</h1>
          <p className="muted">
            Cadastre e gerencie os candles do gráfico secundário deste conjunto.
          </p>
        </div>
      </header>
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
        data &&
        main && (
          <div className="two-columns edit-candles-layout">
            <div>
              <section
                className="panel"
                aria-label="Gerenciar candles secundários"
              >
                <div className="secondary-manager-header">
                  <div>
                    <h2>Candles secundários</h2>
                    <p className="muted">
                      Fontes vinculadas ao gráfico secundário deste conjunto.
                    </p>
                  </div>
                  {!adding && (
                    <button
                      className="primary"
                      disabled={!intervals.length || deleting}
                      onClick={() => {
                        setAdding(true);
                        setNotice("");
                      }}
                    >
                      <Icon name="add" />
                      Cadastrar candles secundários
                    </button>
                  )}
                </div>
                {sources.length ? (
                  sources.map((source) => {
                    const usage = data.usage[source.id];
                    const blocked =
                      !usage.unlink_only &&
                      (!!usage.runs.length || !!usage.primary_sessions.length);
                    const origin =
                      usage.reused === true
                        ? "Cadastrado anteriormente e reutilizado neste principal. Apenas o vínculo será removido."
                        : usage.shared
                          ? "Fonte compartilhada com outros principais. Apenas o vínculo será removido."
                          : "Origem do cadastro não registrada. Apenas o vínculo será removido para preservar os candles.";
                    return (
                      <section
                        className="secondary-source-card"
                        key={source.id}
                        aria-label={datasetName(source)}
                      >
                        <div className="secondary-source-header">
                          <div>
                            <h3>
                              {source.base_asset}/{source.quote_asset} ·{" "}
                              {source.interval}
                              {usage.unlink_only && (
                                <span
                                  className="secondary-source-origin accent"
                                  role="img"
                                  aria-label={origin}
                                  title={origin}
                                >
                                  <Icon name="history" standalone />
                                </span>
                              )}
                            </h3>
                            <p className="accent">
                              {source.candle_count.toLocaleString("pt-BR")}{" "}
                              candles
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`Excluir secundário ${datasetName(source)}`}
                            title={
                              blocked
                                ? "Exclusão indisponível: conjunto em uso"
                                : usage.unlink_only
                                  ? "Remover apenas o vínculo com este principal"
                                  : "Excluir conjunto secundário e seus candles"
                            }
                            className="danger-outline secondary-source-delete"
                            disabled={blocked || busy || deleting}
                            onClick={() => {
                              setTarget(source);
                              setError(undefined);
                            }}
                          >
                            <Icon name="delete" />
                            Excluir secundário
                          </button>
                        </div>
                        <DatasetMetadata
                          dataset={source}
                          utcLabels
                          grouped
                          nameClassName="secondary-source-name"
                          className="secondary-source-metadata"
                        />
                        {!!usage.runs.length && (
                          <p>
                            {usage.runs.length} processamento(s) vinculado(s).
                            {usage.unlink_only
                              ? " Os candles e processamentos serão preservados ao remover o vínculo."
                              : " Exclusão indisponível."}
                          </p>
                        )}
                        {!!usage.primary_sessions.length && (
                          <p>
                            Este conjunto é usado como principal em{" "}
                            {usage.primary_sessions.length} sessão(ões).
                          </p>
                        )}
                      </section>
                    );
                  })
                ) : (
                  <Empty>Nenhum conjunto secundário vinculado.</Empty>
                )}
                {!intervals.length && (
                  <p className="muted">
                    {compatibleIntervals.length
                      ? "Todos os intervalos secundários compatíveis já estão cadastrados."
                      : "O intervalo principal não possui um intervalo secundário compatível."}
                  </p>
                )}
              </section>
              {adding && actualInterval && (
                <section
                  aria-label="Cadastrar candles secundários"
                  className="edit-candles-acquisition"
                >
                  <div className="panel form">
                    <label>
                      Intervalo do gráfico secundário
                      <select
                        value={actualInterval}
                        disabled={busy}
                        onChange={(event) => setInterval(event.target.value)}
                      >
                        {intervals.map((value) => (
                          <option key={value}>{value}</option>
                        ))}
                      </select>
                    </label>
                    <div
                      className="tabs"
                      role="tablist"
                      aria-label="Origem dos candles secundários"
                    >
                      <button
                        role="tab"
                        aria-selected={mode === "binance"}
                        disabled={busy}
                        onClick={() => setMode("binance")}
                      >
                        <Icon name="download" />
                        Buscar na Binance
                      </button>
                      <button
                        role="tab"
                        aria-selected={mode === "json"}
                        disabled={busy}
                        onClick={() => setMode("json")}
                      >
                        <Icon name="upload" />
                        Enviar JSON
                      </button>
                    </div>
                  </div>
                  <CandleAcquisitionForm
                    key={`${id}-${actualInterval}-${mode}`}
                    mode={mode}
                    existingDatasets={data.datasets}
                    preset={{
                      symbol: main.symbol,
                      interval: actualInterval,
                      start: new Date(main.first_open_time_ms)
                        .toISOString()
                        .slice(0, 19),
                      end: new Date(
                        main.last_open_time_ms +
                          duration -
                          visualIntervals[actualInterval],
                      )
                        .toISOString()
                        .slice(0, 19),
                    }}
                    onBusyChange={setBusy}
                    onComplete={async (source, reused) => {
                      await request(path, {
                        method: "POST",
                        body: JSON.stringify({
                          dataset_id: source.id,
                          reused: !!reused,
                        }),
                      });
                      setAdding(false);
                      setNotice(
                        "Candles secundários cadastrados e vinculados ao principal.",
                      );
                      setRevision((value) => value + 1);
                    }}
                  />
                  <button disabled={busy} onClick={() => setAdding(false)}>
                    Cancelar cadastro
                  </button>
                </section>
              )}
            </div>
            <DatasetCard dataset={main} />
          </div>
        )
      )}
      {target && (
        <DeleteConfirmationDialog
          targetId={target.id}
          targetName={datasetName(target)}
          title={
            data?.usage[target.id]?.unlink_only
              ? "Remover vínculo secundário?"
              : "Excluir candles secundários?"
          }
          description={
            data?.usage[target.id]?.unlink_only
              ? "Somente o vínculo com este principal será removido. O conjunto secundário, seus candles, sessões e processamentos serão preservados."
              : "O conjunto e seus candles serão apagados de todos os principais vinculados. Sessões sem processamentos passarão a usar somente o gráfico principal. Esta ação não pode ser desfeita."
          }
          confirmLabel={
            data?.usage[target.id]?.unlink_only
              ? "Remover vínculo"
              : "Excluir candles secundários"
          }
          busy={deleting}
          error={error}
          onCancel={() => setTarget(undefined)}
          onConfirm={() => void remove()}
        />
      )}
    </>
  );
}
