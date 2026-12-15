import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

interface SourceDialogProps {
  title: ReactNode;
  description: ReactNode;
  busy: boolean;
  onClose: () => void;
  tabs: readonly { id: string; label: ReactNode }[];
  activeTab: string;
  onTabChange: (id: string) => void;
  children: ReactNode;
  footer: ReactNode;
  closeLabel?: string;
  className?: string;
  tabGroupLabel?: string;
  tabRole?: "tablist" | "group";
  dialogRef?: RefObject<HTMLDivElement>;
  closeRef?: RefObject<HTMLButtonElement>;
}

/** Shared layout and keyboard behavior. Source adapters own requests and validation. */
export function SourceDialog({
  title,
  description,
  busy,
  onClose,
  tabs,
  activeTab,
  onTabChange,
  children,
  footer,
  closeLabel = "Fechar carregamento de observações",
  className = "external-observation-dialog",
  tabGroupLabel = "Método de carregamento",
  tabRole = "group",
  dialogRef,
  closeRef,
}: SourceDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelId = useId();
  const internalDialog = useRef<HTMLDivElement>(null);
  const internalClose = useRef<HTMLButtonElement>(null);
  const dialog = dialogRef ?? internalDialog;
  const close = closeRef ?? internalClose;
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    const app = document.querySelector<HTMLElement>(".app");
    const inert = app?.inert ?? false;
    if (app) app.inert = true;
    document.body.style.overflow = "hidden";
    close.current?.focus();
    return () => {
      if (app) app.inert = inert;
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [dialog, close]);
  useEffect(() => {
    if (busy) dialog.current?.focus();
  }, [busy, dialog]);
  return createPortal(
    <div
      className="modal-backdrop"
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialog}
        className={`binance-source-dialog ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={busy}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (!busy) onClose();
          }
          if (event.key !== "Tab") return;
          const fields = Array.from(
            dialog.current?.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
            ) ?? [],
          ).filter((field) => !field.closest("[hidden], [inert]"));
          if (!fields.length) {
            event.preventDefault();
            dialog.current?.focus();
            return;
          }
          const first = fields[0],
            last = fields[fields.length - 1];
          if (
            event.shiftKey &&
            (document.activeElement === first ||
              document.activeElement === dialog.current)
          ) {
            event.preventDefault();
            last.focus();
          } else if (
            !event.shiftKey &&
            (document.activeElement === last ||
              document.activeElement === dialog.current)
          ) {
            event.preventDefault();
            first.focus();
          }
        }}
      >
        <header className="binance-source-heading">
          <div>
            <h2 id={titleId}>{title}</h2>
            <p id={descriptionId}>{description}</p>
          </div>
          <button
            ref={close}
            type="button"
            className="icon-button"
            aria-label={closeLabel}
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="cancel" standalone />
          </button>
        </header>
        <div className="tabs" role={tabRole} aria-label={tabGroupLabel}>
          {tabs.map((tab, index) => (
            <button
              key={tab.id}
              ref={(element) => {
                tabButtons.current[index] = element;
              }}
              id={`${panelId}-${tab.id}`}
              type="button"
              disabled={busy}
              role={tabRole === "tablist" ? "tab" : undefined}
              aria-selected={
                tabRole === "tablist" ? activeTab === tab.id : undefined
              }
              aria-pressed={
                tabRole === "group" ? activeTab === tab.id : undefined
              }
              aria-controls={tabRole === "tablist" ? panelId : undefined}
              tabIndex={
                tabRole === "tablist"
                  ? activeTab === tab.id
                    ? 0
                    : -1
                  : undefined
              }
              onClick={() => onTabChange(tab.id)}
              onKeyDown={(event) => {
                if (
                  tabRole !== "tablist" ||
                  !["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                    event.key,
                  )
                )
                  return;
                event.preventDefault();
                const next =
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? tabs.length - 1
                      : (index +
                          (event.key === "ArrowLeft" ? -1 : 1) +
                          tabs.length) %
                        tabs.length;
                onTabChange(tabs[next].id);
                tabButtons.current[next]?.focus();
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {tabRole === "tablist" ? (
          <div
            id={panelId}
            role="tabpanel"
            aria-labelledby={`${panelId}-${activeTab}`}
          >
            {children}
          </div>
        ) : (
          children
        )}
        <footer className="binance-source-footer">{footer}</footer>
      </div>
    </div>,
    document.body,
  );
}
