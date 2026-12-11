import { useCallback, useEffect, useState } from "react";
import {
  getOverview,
  type LivePost,
  type OverviewData,
  type OverviewWindow,
} from "../lib/api";

interface OverviewState {
  settledKey: string | null;
  data: OverviewData | null;
  error: string | null;
  lastUpdated: number | null;
}

export function useOverview(window: OverviewWindow) {
  const [refreshNonce, setRefreshNonce] = useState(0);
  const requestKey = `${window}:${refreshNonce}`;

  const [state, setState] = useState<OverviewState>({
    settledKey: null,
    data: null,
    error: null,
    lastUpdated: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    getOverview(window, controller.signal)
      .then((data) => {
        setState({
          settledKey: requestKey,
          data,
          error: null,
          lastUpdated: Date.now(),
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          settledKey: requestKey,
          error: err instanceof Error ? err.message : "Failed to load overview",
        }));
      });

    return () => controller.abort();
  }, [window, requestKey]);

  const refresh = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  const incrementWithPost = useCallback((newPost: LivePost) => {
    setState((prev) => {
      if (!prev.data) return prev;
      return {
        ...prev,
        lastUpdated: Date.now(),
        data: {
          ...prev.data,
          social: {
            ...prev.data.social,
            total_posts: prev.data.social.total_posts + 1,
            bug_posts:
              prev.data.social.bug_posts +
              (newPost.topic_tag === "Bugs/Crashes" ? 1 : 0),
            leak_posts:
              prev.data.social.leak_posts +
              (newPost.topic_tag === "Leaks/Security" ? 1 : 0),
          },
        },
      };
    });
  }, []);

  return {
    overview: state.data,
    loading: state.settledKey !== requestKey,
    initialLoading: state.data === null && state.settledKey !== requestKey,
    error: state.error,
    lastUpdated: state.lastUpdated,
    refresh,
    incrementWithPost,
  };
}
