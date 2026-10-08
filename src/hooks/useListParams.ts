import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { PAGE_SIZES } from "../components/form/pageSizes";

// List state lives in the URL (page, limit, search, sort, order) so refresh and Back keep the place.
export interface ListParams {
  page: number;
  limit: number;
  search: string;
  sort: string;
  order: "asc" | "desc";
}

interface Defaults {
  sort: string;
  order: "asc" | "desc";
  sorts: readonly string[];
}

const NO_SORT: Defaults = { sort: "", order: "desc", sorts: [] };

export function parseListParams(search: URLSearchParams, defaults: Defaults): ListParams {
  const page = Number(search.get("page"));
  const limit = Number(search.get("limit"));
  const sort = search.get("sort") ?? "";
  const order = search.get("order");
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    limit: (PAGE_SIZES as readonly number[]).includes(limit) ? limit : PAGE_SIZES[0],
    search: (search.get("search") ?? "").trim().slice(0, 20),
    sort: defaults.sorts.includes(sort) ? sort : defaults.sort,
    order: order === "asc" || order === "desc" ? order : defaults.order,
  };
}

export function useListParams(defaults: Defaults = NO_SORT) {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(
    () => parseListParams(searchParams, defaults),
    // defaults are module constants in every caller
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchParams],
  );

  // Merges changes into the URL, keeping unrelated params such as ?farmer=.
  const update = useCallback(
    (changes: Partial<Record<keyof ListParams | "farmer" | "status" | "d", string | number | null>>) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [name, value] of Object.entries(changes)) {
            if (value === null || value === "" || value === undefined) next.delete(name);
            else next.set(name, String(value));
          }
          return next;
        },
        { replace: false },
      );
    },
    [setSearchParams],
  );

  return { params, update, searchParams };
}
