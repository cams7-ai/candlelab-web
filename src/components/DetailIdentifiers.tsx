import { useState } from "react";
import { IconButton } from "./IconButton";

function Identifier({ label, value }: { label: string; value: string }) {
  const [message, setMessage] = useState("");
  return (
    <div>
      <dt>{label}</dt>
      <dd className="detail-identifier">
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
          <span className="detail-copy-status" role="status">
            {message}
          </span>
        )}
      </dd>
    </div>
  );
}

export function DetailIdentifiers({
  entries,
  className,
}: {
  entries: [string, string][];
  className?: string;
}) {
  return (
    <details className="detail-identifiers">
      <summary>Identificadores</summary>
      <dl className={className}>
        {entries.map(([label, value]) => (
          <Identifier key={`${label}-${value}`} label={label} value={value} />
        ))}
      </dl>
    </details>
  );
}
