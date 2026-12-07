import { memo, useState, type ComponentProps } from "react";
import { Chart } from "./Chart";
import { Loading } from "./common";

const StableChart = memo(Chart);

/** Keep the last complete snapshot mounted while the next run is loading. */
export function SynchronizedChart({
  loading,
  chartProps,
}: {
  loading: boolean;
  chartProps: ComponentProps<typeof Chart>;
}) {
  const [ready, setReady] = useState(loading ? undefined : chartProps);
  if (!loading && ready !== chartProps) setReady(chartProps);
  return (
    <>
      {loading && <Loading />}
      <div
        style={{ visibility: loading ? "hidden" : undefined }}
        aria-hidden={loading || undefined}
      >
        {ready && <StableChart {...ready} />}
      </div>
    </>
  );
}
