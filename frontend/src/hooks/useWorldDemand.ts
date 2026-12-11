import { useCallback, useEffect, useState } from "react";
import { getWorldDemand, type CountryDemand } from "../lib/api";

interface WorldDemandState {
  settledNonce: number | null;
  countries: CountryDemand[];
  error: string | null;
  lastUpdated: number | null;
}

export function useWorldDemand() {
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [state, setState] = useState<WorldDemandState>({
    settledNonce: null,
    countries: [],
    error: null,
    lastUpdated: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    getWorldDemand(controller.signal)
      .then((countries) => {
        setState({
          settledNonce: refreshNonce,
          countries,
          error: null,
          lastUpdated: Date.now(),
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          settledNonce: refreshNonce,
          error:
            err instanceof Error ? err.message : "Failed to load world demand",
        }));
      });

    return () => controller.abort();
  }, [refreshNonce]);

  const refresh = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  return {
    countries: state.countries,
    loading: state.settledNonce !== refreshNonce,
    initialLoading:
      state.settledNonce === null && state.countries.length === 0,
    error: state.error,
    lastUpdated: state.lastUpdated,
    refresh,
  };
}
