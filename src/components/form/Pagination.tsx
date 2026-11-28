import { useId } from "react";
import type { PageMeta } from "../../api/types";

import { PAGE_SIZES } from "./pageSizes";

interface PaginationProps {
  /** The envelope `meta` of the loaded page (REQ-NF-PERF-1.4). */
  meta: PageMeta | null;
  limit: number;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  disabled?: boolean;
  /** Page sizes offered in the selector (default PAGE_SIZES, so other screens are unchanged). */
  pageSizes?: readonly number[];
}

export default function Pagination({
  meta,
  limit,
  onPageChange,
  onLimitChange,
  disabled,
  pageSizes = PAGE_SIZES,
}: PaginationProps) {
  const id = useId();
  const page = meta?.page ?? 1;
  const totalPages = Math.max(meta?.totalPages ?? 1, 1);
  const hasPrevious = page > 1;
  const hasNext = page < totalPages;

  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn btn-secondary"
        disabled={disabled || !meta || !hasPrevious}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </button>
      <span>
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={disabled || !meta || !hasNext}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </button>
      <span className="text-sm text-secondary">{meta?.total ?? 0} in total</span>
      <label htmlFor={id} className="flex items-center gap-2 text-sm">
        Per page
        <select
          id={id}
          className="field-input !w-auto"
          value={limit}
          disabled={disabled}
          onChange={(event) => onLimitChange(Number(event.target.value))}
        >
          {pageSizes.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
