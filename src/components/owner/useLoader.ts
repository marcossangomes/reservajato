"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type LoadStatus = "loading" | "error" | "ready";

/** Loads data once on mount; exposes `reload` and a setter for local updates. */
export function useLoader<T>(loader: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [status, setStatus] = useState<LoadStatus>("loading");

  const loaderRef = useRef(loader);

  const fetchData = useCallback(async () => {
    try {
      setData(await loaderRef.current());
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  // The status already starts as "loading", so the first fetch sets no state synchronously.
  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const reload = useCallback(() => {
    setStatus("loading");
    void fetchData();
  }, [fetchData]);

  return { data, setData, status, reload };
}
