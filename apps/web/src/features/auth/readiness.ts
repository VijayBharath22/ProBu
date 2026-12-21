import { useEffect, useState } from "react";
import { apiOrigin, apiUrl } from "@/lib/api";

export function useApiReadiness() {
  const [phase, setPhase] = useState<"checking" | "ready" | "unavailable">(
    apiOrigin ? "checking" : "ready",
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!apiOrigin) return;
    const lifetime = new AbortController();
    const deadline = Date.now() + 90_000;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = 1_000;

    async function probe() {
      if (lifetime.signal.aborted) return;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        setPhase("unavailable");
        return;
      }
      const signal = AbortSignal.any([
        lifetime.signal,
        AbortSignal.timeout(Math.min(10_000, remaining)),
      ]);
      try {
        const response = await fetch(apiUrl("/ready"), {
          credentials: "omit",
          cache: "no-store",
          signal,
        });
        if (
          response.ok &&
          response.headers
            .get("content-type")
            ?.startsWith("application/json") &&
          (await response.json())?.status === "ready"
        ) {
          if (!lifetime.signal.aborted) setPhase("ready");
          return;
        }
      } catch {
        // A sleeping service or a network interruption can be retried.
      }
      if (lifetime.signal.aborted) return;
      retry = setTimeout(
        () => void probe(),
        Math.max(
          0,
          Math.min(delay + Math.random() * 250, 10_000, deadline - Date.now()),
        ),
      );
      delay *= 2;
    }

    // StrictMode can clean up the first effect before this task starts.
    retry = setTimeout(() => void probe(), 0);
    return () => {
      clearTimeout(retry);
      lifetime.abort();
    };
  }, [attempt]);
  return {
    phase,
    retry: () => {
      setPhase("checking");
      setAttempt((value) => value + 1);
    },
  };
}
