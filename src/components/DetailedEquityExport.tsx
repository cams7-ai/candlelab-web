import { useState } from "react";
import { Icon } from "./Icon";
import { downloadDetailedEquity } from "../equityExport";
import type { Run } from "../types";

export function DetailedEquityExport({ run }: { run: Run }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setBusy(true);
    setError("");
    try {
      await downloadDetailedEquity(run.id);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível baixar a curva.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        className="button secondary"
        disabled={busy}
        onClick={() => void download()}
      >
        <Icon name="download" />
        {busy ? "Preparando curva…" : "Baixar curva detalhada (CSV)"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
