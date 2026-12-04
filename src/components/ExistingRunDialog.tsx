import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { ErrorNotice } from "./common";

export function ExistingRunDialog({
  busy,
  error,
  onClose,
  onOpen,
  onRepeat,
}: {
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onOpen: () => void;
  onRepeat: () => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const app = document.querySelector<HTMLElement>(".app");
    const inert = app?.inert ?? false;
    if (app) app.inert = true;
    document.body.style.overflow = "hidden";
    open.current?.focus();
    return () => {
      if (app) app.inert = inert;
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return createPortal(
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialog}
        className="delete-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title}
        aria-busy={busy}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !busy) onClose();
          if (event.key !== "Tab") return;
          const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>(
            "button:not(:disabled)",
          );
          if (!buttons?.length) {
            event.preventDefault();
            dialog.current?.focus();
            return;
          }
          const first = buttons[0],
            last = buttons[buttons.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <div className="delete-dialog-content">
          <h2 id={title}>Configuração já processada</h2>
          <p>
            Já existe um processamento com esta configuração nesta sessão. Abra
            o existente ou confirme uma nova execução.
          </p>
          {error != null && <ErrorNotice error={error} />}
        </div>
        <footer className="delete-dialog-actions">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button
            ref={open}
            type="button"
            className="primary"
            disabled={busy}
            onClick={onOpen}
          >
            Abrir existente
          </button>
          <button type="button" disabled={busy} onClick={onRepeat}>
            {busy ? "Iniciando…" : "Executar novamente"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
