import { IconButton } from "./IconButton";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { api, ApiError } from "../api";
import { useQuery } from "../hooks";
import type { SessionTimeWindow, TimeWindowRange } from "../types";
import { utc } from "../utils";
import { ErrorNotice, Loading } from "./common";
import { DeleteConfirmationDialog } from "./DeleteConfirmationDialog";

export function SavedTimeWindows({
  sessionId,
  getRange,
  onUse,
  defaultName = "",
}: {
  sessionId: string;
  getRange: () => TimeWindowRange | undefined;
  onUse: (window: TimeWindowRange) => void;
  defaultName?: string;
}) {
  const windows = useQuery(
    (signal) => api.timeWindows(sessionId, signal),
    [sessionId],
  );
  const [customName, setCustomName] = useState<string>();
  const name = customName ?? defaultName;
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [message, setMessage] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<SessionTimeWindow>();
  const controller = useRef<AbortController>();
  useEffect(() => () => controller.current?.abort(), []);
  const selected = windows.data?.find((item) => item.id === selectedId);

  async function mutate(action: (signal: AbortSignal) => Promise<void>) {
    if (busy) return;
    const pending = new AbortController();
    controller.current = pending;
    setBusy(true);
    setError(undefined);
    setMessage("");
    try {
      await action(pending.signal);
      if (!pending.signal.aborted) windows.retry();
    } catch (error) {
      if (!pending.signal.aborted) {
        setError(error);
        if (
          error instanceof ApiError &&
          error.body.error.code === "TIME_WINDOW_EXISTS"
        )
          windows.retry();
      }
    } finally {
      if (!pending.signal.aborted) setBusy(false);
    }
  }

  return (
    <div
      className="saved-time-windows"
      role="group"
      aria-label="Janelas salvas da sessão"
    >
      <div className="time-window-card">
        <div className="time-window-card-heading">
          <Icon name="save" />
          <strong>Salvar este período</strong>
        </div>
        <p className="time-window-card-description">
          Guarde o intervalo informado para consultar depois.
        </p>
        <div className="time-window-save-fields">
          <label>
            Nome da janela
            <input
              maxLength={200}
              value={name}
              onChange={(event) => setCustomName(event.target.value)}
              placeholder="Ex.: Abertura da semana"
              disabled={busy}
            />
          </label>
          <button
            type="button"
            disabled={
              busy || !name.trim() || windows.loading || Boolean(windows.error)
            }
            onClick={() => {
              const range = getRange();
              if (!range) return;
              const duplicate = windows.data?.find(
                (item) =>
                  item.start_time_ms === range.start_time_ms &&
                  item.end_time_ms === range.end_time_ms,
              );
              if (duplicate) {
                setSelectedId(duplicate.id);
                setMessage("");
                setError(
                  new Error(
                    "Já existe uma janela com este intervalo nesta sessão. Selecione Utilizar janela salva para aplicá-la.",
                  ),
                );
                return;
              }
              void mutate(async (signal) => {
                const saved = await api.saveTimeWindow(
                  sessionId,
                  { ...range, name: name.trim() },
                  signal,
                );
                if (signal.aborted) return;
                setSelectedId(saved.id);
                setCustomName(undefined);
                setMessage("Janela salva nesta sessão.");
              });
            }}
          >
            <Icon name={busy ? "loading" : "save"} spin={busy} />
            Salvar janela
          </button>
        </div>
      </div>
      <div className="time-window-card">
        <div className="time-window-card-heading">
          <Icon name="saved" />
          <strong>Janelas da sessão</strong>
          <span className="time-window-saved-count">
            {windows.data?.length ?? 0}
          </span>
        </div>
        <p className="time-window-card-description">
          Selecione uma janela para aplicar ao gráfico.
        </p>
        {windows.loading ? (
          <Loading />
        ) : windows.error ? (
          <ErrorNotice error={windows.error} retry={windows.retry} />
        ) : windows.data?.length ? (
          <>
            <label>
              Janelas salvas
              <select
                value={selectedId}
                disabled={busy}
                onChange={(event) => {
                  setSelectedId(event.target.value);
                  setError(undefined);
                  setMessage("");
                }}
              >
                <option value="">Selecione uma janela</option>
                {[...windows.data]
                  .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
            {selected && (
              <p className="time-window-saved-range">
                <Icon name="clock" /> {utc(selected.start_time_ms)} —{" "}
                {utc(selected.end_time_ms)}
              </p>
            )}
            <div className="time-window-saved-actions">
              <button
                type="button"
                disabled={busy || !selected}
                onClick={() => {
                  if (selected) onUse(selected);
                }}
              >
                <Icon name="run" />
                Utilizar janela salva
              </button>
              <IconButton
                type="button"
                className="negative"
                disabled={busy || !selected}
                onClick={() => {
                  setError(undefined);
                  setDeleteTarget(selected);
                }}
                label="Excluir janela salva"
                icon="delete"
              />
            </div>
          </>
        ) : (
          <div className="time-window-empty">
            <Icon name="saved" standalone />
            <p>Nenhuma janela salva nesta sessão.</p>
          </div>
        )}
      </div>
      {busy && (
        <p className="time-window-feedback" role="status">
          <Icon name="loading" spin /> Processando…
        </p>
      )}
      {message && (
        <p className="time-window-feedback" role="status">
          <Icon name="success" />
          {message}
        </p>
      )}
      {error != null && !deleteTarget && <ErrorNotice error={error} />}
      {deleteTarget && (
        <DeleteConfirmationDialog
          targetId={deleteTarget.id}
          targetName={deleteTarget.name}
          title="Excluir janela de tempo?"
          description="A janela salva será removida desta sessão. Os candles e indicadores serão preservados."
          confirmLabel="Excluir janela"
          busy={busy}
          error={error}
          onCancel={() => {
            setDeleteTarget(undefined);
            setError(undefined);
          }}
          onConfirm={() =>
            void mutate(async (signal) => {
              await api.deleteTimeWindow(sessionId, deleteTarget.id, signal);
              if (signal.aborted) return;
              setSelectedId("");
              setDeleteTarget(undefined);
              setMessage(
                "Janela excluída. O intervalo exibido permanece até você fechar ou atualizar a janela.",
              );
            })
          }
        />
      )}
    </div>
  );
}
