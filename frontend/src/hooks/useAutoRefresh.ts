import { useEffect, useRef } from "react";

export function useAutoRefresh(
  onRefresh: () => void,
  intervalMs = 60000,
  enabled = true
) {
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    const triggerIfVisible = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        onRefreshRef.current();
      }
    };

    const id = setInterval(triggerIfVisible, intervalMs);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        onRefreshRef.current();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [intervalMs, enabled]);
}
