import { Fragment } from "react";
import { secondaryParameterEntries } from "../secondarySignals";
import type { Run } from "../types";

export function SecondarySignalParameters({ run }: { run: Run }) {
  const entries = secondaryParameterEntries(run);
  if (!entries.length) return null;
  return (
    <div className="metric">
      {entries.map(([label, value]) => (
        <Fragment key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </div>
  );
}
