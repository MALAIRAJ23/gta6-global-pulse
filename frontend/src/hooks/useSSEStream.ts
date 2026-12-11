import { useEffect, useRef, useState } from "react";
import { API_BASE, type LivePost } from "../lib/api";

interface UseSSEStreamOptions {
  onPost: (post: LivePost) => void;
  onRefresh: () => void;
}

const INITIAL_RETRY_MS = 1000;
const MAX_RETRY_MS = 30000;

export function useSSEStream({ onPost, onRefresh }: UseSSEStreamOptions) {
  const [sseLive, setSseLive] = useState(false);

  const onPostRef = useRef(onPost);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onPostRef.current = onPost;
  }, [onPost]);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    let closed = false;
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = INITIAL_RETRY_MS;

    const connect = () => {
      if (closed) return;
      es = new EventSource(`${API_BASE}/api/stream`);

      es.addEventListener("connected", () => {
        if (closed) return;
        retryDelay = INITIAL_RETRY_MS;
        setSseLive(true);
      });

      es.addEventListener("post", (event) => {
        if (closed) return;
        try {
          const parsed = JSON.parse((event as MessageEvent).data) as LivePost;
          onPostRef.current(parsed);
        } catch (err) {
          console.error("Failed to parse SSE post event:", err);
        }
      });

      es.addEventListener("refresh", () => {
        if (closed) return;
        onRefreshRef.current();
      });

      es.onerror = () => {
        if (closed) return;
        setSseLive(false);
        es?.close();
        es = null;

        const waitMs = retryDelay;
        retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS);
        retryTimer = setTimeout(connect, waitMs);
      };
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      es?.close();
    };
  }, []);

  return { sseLive };
}
