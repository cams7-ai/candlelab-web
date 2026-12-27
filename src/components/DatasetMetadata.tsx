import type { Dataset } from "../types";
import { datasetName, utc } from "../utils";

export function DatasetMetadata({
  dataset,
  utcLabels = false,
  grouped = false,
  className,
  nameClassName,
}: {
  dataset: Dataset;
  utcLabels?: boolean;
  grouped?: boolean;
  className?: string;
  nameClassName?: string;
}) {
  const suffix = utcLabels ? " (UTC)" : "";
  const rows = [
    ["Nome", datasetName(dataset)],
    ["Origem", dataset.source],
    [`Primeira abertura${suffix}`, utc(dataset.first_open_time_ms)],
    [`Última abertura${suffix}`, utc(dataset.last_open_time_ms)],
  ];
  return (
    <dl className={className}>
      {rows.map(([label, value], index) =>
        grouped ? (
          <div key={label} className={index === 0 ? nameClassName : undefined}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ) : (
          <DatasetField key={label} label={label} value={value} />
        ),
      )}
    </dl>
  );
}

function DatasetField({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}
