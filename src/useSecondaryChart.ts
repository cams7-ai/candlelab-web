import { useEffect, useState } from "react";
import type { Run, TimeWindowRange } from "./types";

/** A secondary chart uses only the source recorded by a completed processing. */
export function useSecondaryChart(sessionId: string, run?: Run) {
  const [secondaryWindow, setSecondaryWindow] = useState<TimeWindowRange>();
  const processingSecondaryId =
    run?.status === "completed" && run.policy?.secondary_interval
      ? run.policy.secondary_dataset_id
      : undefined;
  const processingSecondaryInterval = processingSecondaryId
    ? run?.policy?.secondary_interval
    : undefined;
  useEffect(() => {
    setSecondaryWindow(undefined);
  }, [sessionId]);
  return {
    secondaryWindow,
    setSecondaryWindow,
    processingSecondaryId,
    processingSecondaryInterval,
    secondaryDatasetId: processingSecondaryId,
  };
}
