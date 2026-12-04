import { useEffect, useState } from "react";

// SessionDetail and Chart are keyed by session ID, so each session initializes
// its own view. sessionStorage survives navigation without sharing between tabs.
export function useSessionViewState<T>(
  sessionId: string | undefined,
  name: string,
  initial: T,
) {
  const key = sessionId
    ? `candlelab:session-view:v1:${encodeURIComponent(sessionId)}:${name}`
    : undefined;
  const [value, setValue] = useState<T>(() => {
    if (key) {
      try {
        const saved = sessionStorage.getItem(key);
        if (saved !== null) return JSON.parse(saved) as T;
      } catch {
        // An unavailable store must not prevent the chart from opening.
      }
    }
    return initial;
  });
  useEffect(() => {
    if (!key) return;
    try {
      if (value === undefined) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Keep the view usable when browser storage is unavailable or full.
    }
  }, [key, value]);
  return [value, setValue] as const;
}
