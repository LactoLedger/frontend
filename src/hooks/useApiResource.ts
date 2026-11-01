import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { describeApiError, isApiError } from "../api/errors";

interface Loaded<T> {
  key: number;
  data: T | null;
  error: string | null;
}

// Single-resource sibling of usePagedResource. Aborts on unmount and reload, ignores stale results,
// sends an initial-load 403 to /403 (UX only), returns other errors as text and keeps the last data.
// A 401 is not handled here: the caller's API layer ends the session.
export function useApiResource<T>(fetcher: (signal: AbortSignal) => Promise<T>) {
  const navigate = useNavigate();
  const [reloadToken, setReloadToken] = useState(0);
  const [result, setResult] = useState<Loaded<T> | null>(null);
  const hasLoaded = useRef(false);
  const latest = useRef(fetcher);

  useEffect(() => {
    latest.current = fetcher;
  });

  useEffect(() => {
    const controller = new AbortController();
    void latest
      .current(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        hasLoaded.current = true;
        setResult({ key: reloadToken, data, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isApiError(error) && error.status === 403 && !hasLoaded.current) {
          void navigate("/403", { replace: true });
          return;
        }
        setResult((previous) => ({
          key: reloadToken,
          data: previous?.data ?? null,
          error: describeApiError(error),
        }));
      });
    return () => controller.abort();
  }, [reloadToken, navigate]);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  return {
    data: result?.data ?? null,
    loading: result === null || result.key !== reloadToken,
    error: result && result.key === reloadToken ? result.error : null,
    reload,
  };
}
