import { useId, type ReactNode } from "react";
import { Icon } from "./Icon";

/** Keep expanded list content visibly tied to the item that opened it. */
export function ListDetails({
  title,
  subtitle,
  identifier,
  headingId,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  identifier?: string;
  headingId?: string;
  children: ReactNode;
}) {
  const generatedId = useId();
  const id = headingId ?? `${generatedId}-heading`;
  return (
    <div className="list-details" role="region" aria-labelledby={id}>
      <div className="list-detail-heading">
        <div>
          <h3 id={id}>
            <Icon name="details" />
            {title}
          </h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {identifier && (
          <code className="list-detail-id" title={identifier}>
            ID{" "}
            {identifier.length > 16
              ? `${identifier.slice(0, 8)}…${identifier.slice(-4)}`
              : identifier}
          </code>
        )}
      </div>
      {children}
    </div>
  );
}
