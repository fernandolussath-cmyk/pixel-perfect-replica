import { useCallback, useEffect, useRef, useState } from "react";

type AsyncState<T> = { data: T | null; failed: boolean; loading: boolean };

/** Loads once per change of `deps`, keeps the last answer on screen while reloading, and ignores stale answers. */
export function useAsync<T>(load: () => Promise<T>, deps: readonly unknown[]) {
  const [state, setState] = useState<AsyncState<T>>({ data: null, failed: false, loading: true });
  const run = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loader = useCallback(load, deps);

  const reload = useCallback(async () => {
    const id = ++run.current;
    setState((current) => ({ ...current, failed: false, loading: true }));
    try {
      const data = await loader();
      if (id === run.current) setState({ data, failed: false, loading: false });
    } catch {
      if (id === run.current) setState((current) => ({ data: current.data, failed: true, loading: false }));
    }
  }, [loader]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { ...state, reload };
}
