import { useCallback, useEffect, useState } from "react";
import { getPosts, type LivePost } from "../lib/api";

interface PostsState {
  settledKey: string | null;
  posts: LivePost[];
  error: string | null;
  lastUpdated: number | null;
}

export function usePosts(topic: string, keyword: string) {
  const [refreshNonce, setRefreshNonce] = useState(0);
  const trimmedKeyword = keyword.trim();
  const requestKey = `${topic}:${trimmedKeyword}:${refreshNonce}`;

  const [state, setState] = useState<PostsState>({
    settledKey: null,
    posts: [],
    error: null,
    lastUpdated: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    getPosts(
      { limit: 60, topic, keyword: trimmedKeyword },
      controller.signal
    )
      .then((posts) => {
        setState({
          settledKey: requestKey,
          posts,
          error: null,
          lastUpdated: Date.now(),
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          settledKey: requestKey,
          error: err instanceof Error ? err.message : "Failed to load posts",
        }));
      });

    return () => controller.abort();
  }, [topic, trimmedKeyword, requestKey]);

  const refresh = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  const prependPost = useCallback(
    (newPost: LivePost, activeTopic: string, activeKeyword: string) => {
      const normalizedKw = activeKeyword.trim().toLowerCase();
      setState((prev) => {
        if (activeTopic !== "All" && newPost.topic_tag !== activeTopic) {
          return prev;
        }
        if (
          normalizedKw &&
          !newPost.text.toLowerCase().includes(normalizedKw)
        ) {
          return prev;
        }
        if (prev.posts.some((p) => p.post_id === newPost.post_id)) {
          return prev;
        }
        return {
          ...prev,
          lastUpdated: Date.now(),
          posts: [newPost, ...prev.posts].slice(0, 60),
        };
      });
    },
    []
  );

  return {
    posts: state.posts,
    loading: state.settledKey !== requestKey,
    initialLoading: state.settledKey === null && state.posts.length === 0,
    error: state.error,
    lastUpdated: state.lastUpdated,
    refresh,
    prependPost,
  };
}
