import { allPages } from "./api";
import { useQuery } from "./hooks";
import type { Dataset } from "./types";

/** All source selectors use the same paginated, abortable dataset query. */
export function useDatasets() {
  return useQuery(
    (signal) => allPages<Dataset>("/datasets?limit=100", signal),
    [],
  );
}
