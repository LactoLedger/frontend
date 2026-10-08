import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ApiResult } from "../api/http";
import { describeApiError, isApiError } from "../api/errors";
import type { PageMeta } from "../api/types";

interface Loaded<T> {
  key: string;
  items: T[];
  meta: PageMeta | null;
  error: string | null;
}

// Loads one page. Aborts the previous request when params change or on unmount, ignores stale
// responses, and sends an initial-load 403 to /403 (UX only: the backend decides). Other errors
// are returned for inline display; the last loaded items stay visible meanwhile.
export function usePagedResource<T, P>(
  fetcher: (params: P, signal: AbortSignal) => Promise<ApiResult<T[]>>,
  params: P,
) {
  const navigate = useNavigate();
  const [reloadToken, setReloadToken] = useState(0);
  const [result, setResult] = useState<Loaded<T> | null>(null);
  const hasLoaded = useRef(false);
  const latest = useRef({ fetcher, params });

  const paramsKey = JSON.stringify(params);
  const key = `${paramsKey}#${reloadToken}`;

  useEffect(() => {
    latest.current = { fetcher, params };
  });

  useEffect(() => {
    const controller = new AbortController();
    const { fetcher: load, params: current } = latest.current;
    void load(current, controller.signal)
      .then(({ data, meta }) => {
        if (controller.signal.aborted) return;
        hasLoaded.current = true;
        setResult({ key, items: data ?? [], meta, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return; // stale or unmounted
        if (isApiError(error) && error.status === 403 && !hasLoaded.current) {
          void navigate("/403", { replace: true });
          return;
        }
        setResult((previous) => ({
          key,
          items: previous?.items ?? [],
          meta: previous?.meta ?? null,
          error: describeApiError(error),
        }));
      });
    return () => controller.abort();
  }, [key, navigate]);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  return {
    items: result?.items ?? [],
    meta: result?.meta ?? null,
    loading: result === null || result.key !== key,
    error: result && result.key === key ? result.error : null,
    reload,
  };
}
