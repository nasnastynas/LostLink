import { useEffect, useState } from "react";

export type ListState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; rows: T[] };

export default function useAccountList<T>(
  owner: string | undefined,
  load: (owner: string) => Promise<T[]>,
  refreshMs?: number,
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ owner: string; attempt: number; state: ListState<T> }>();
  useEffect(() => {
    if (!owner) return;
    let active = true;
    let request = 0;
    const refresh = () => {
      const latest = ++request;
      void load(owner).then(
        (rows) => {
          if (active && request === latest)
            setResult({ owner, attempt, state: { status: "ready", rows } });
        },
        (error: unknown) => {
          if (active && request === latest)
            setResult({
              owner,
              attempt,
              state: {
                status: "error",
                message: error instanceof Error ? error.message : "Could not load data.",
              },
            });
        },
      );
    };
    refresh();
    const refreshVisible = () => {
      if (!document.hidden) refresh();
    };
    const timer = refreshMs ? window.setInterval(refreshVisible, refreshMs) : undefined;
    if (refreshMs) window.addEventListener("focus", refreshVisible);
    return () => {
      active = false;
      if (timer !== undefined) window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
    };
  }, [owner, attempt, load, refreshMs]);
  const state: ListState<T> =
    owner && result?.owner === owner && result.attempt === attempt
      ? result.state
      : { status: "loading" };
  function update(apply: (rows: T[]) => T[]) {
    if (state.status !== "ready") {
      retry();
      return;
    }
    setResult((current) =>
      current &&
      current.owner === owner &&
      current.attempt === attempt &&
      current.state.status === "ready"
        ? { ...current, state: { status: "ready", rows: apply(current.state.rows) } }
        : current,
    );
  }
  function retry() {
    setAttempt((value) => value + 1);
  }
  function reset() {
    setResult(undefined);
    retry();
  }
  return { state, retry, reset, update };
}
