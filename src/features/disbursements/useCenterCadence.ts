import { useCallback, useEffect, useRef, useState } from "react";
import { getOwnCollectionCenter } from "../../api/centersApi";
import type { FrequencyContext } from "../../api/types";

export type CenterCadence =
  | { state: "loading" }
  | { state: "ready"; value: FrequencyContext }
  | { state: "failed" };

async function fetchCadence(): Promise<FrequencyContext | null> {
  try {
    const center = await getOwnCollectionCenter();
    const value = center.disbursementFrequency;
    return value === "WEEKLY" || value === "MONTHLY" ? value : null;
  } catch {
    return null;
  }
}

// The Collection Center's configured cadence (REQ-FUNC-DISB.11), read fresh (not from the cached session).
export function useCenterCadence() {
  const [cadence, setCadence] = useState<CenterCadence>({ state: "loading" });
  const mounted = useRef(true);
  const latest = useRef(0);

  const load = useCallback(async (): Promise<FrequencyContext | null> => {
    latest.current += 1;
    const mine = latest.current;
    const value = await fetchCadence();
    if (mounted.current && mine === latest.current) {
      setCadence(value ? { state: "ready", value } : { state: "failed" });
    }
    return value;
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  const reload = useCallback(() => load(), [load]);
  const retry = useCallback(() => {
    setCadence({ state: "loading" });
    return load();
  }, [load]);

  return { cadence, reload, retry };
}
