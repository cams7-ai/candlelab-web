import { useMemo, useState } from "react";
import { Icon } from "./Icon";

export function AuxiliaryData({
  value,
  summaryOnly = false,
}: {
  value: string | number;
  summaryOnly?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const count = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(String(value));
      return Array.isArray(parsed) ? parsed.length : undefined;
    } catch {
      return undefined;
    }
  }, [value]);
  return (
    <div className="auxiliary-data-summary">
      <span>
        {count == null
          ? summaryOnly
            ? "Quantidade indisponível"
            : "Dados auxiliares JSON"
          : count === 1
            ? "1 observação importada"
            : `${count} observações importadas`}
      </span>
      {!summaryOnly && (
        <details onToggle={(event) => setExpanded(event.currentTarget.open)}>
          <summary>
            <Icon name="json" />
            Ver dados auxiliares
          </summary>
          {expanded && (
            <pre className="auxiliary-data-json">{String(value)}</pre>
          )}
        </details>
      )}
    </div>
  );
}
