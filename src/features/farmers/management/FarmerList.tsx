import { useEffect, useState } from "react";
import { listFarmers } from "../../../api/farmersApi";
import FormMessage from "../../../components/form/FormMessage";
import Pagination from "../../../components/form/Pagination";
import SelectField from "../../../components/form/SelectField";
import StatusChip from "../../../components/form/StatusChip";
import TextField from "../../../components/form/TextField";
import type { ListParams } from "../../../hooks/useListParams";
import { usePagedResource } from "../../../hooks/usePagedResource";
import { SEARCH_DEBOUNCE_MS } from "./farmerListConfig";
import { phoneTypeLabel } from "./labels";

interface FarmerListProps {
  params: ListParams;
  /** Bumped by the page after a write, so the list reloads. */
  version: number;
  selectedId: string | null;
  onParams: (changes: Record<string, string | number | null>) => void;
  onSelect: (farmerId: string) => void;
}

interface FarmerQuery {
  page: number;
  limit: number;
  search: string;
  order: string;
  version: number;
}

const fetchPage = (query: FarmerQuery, signal: AbortSignal) =>
  listFarmers({
    page: query.page,
    limit: query.limit,
    search: query.search,
    sort: "createdAt",
    order: query.order as "asc" | "desc",
    signal,
  });

// Server-side paged, searchable and sortable list of the Farmers of the caller's Collection Center.
export default function FarmerList({ params, version, selectedId, onParams, onSelect }: FarmerListProps) {
  const query: FarmerQuery = {
    page: params.page,
    limit: params.limit,
    search: params.search,
    order: params.order,
    version,
  };
  const { items, meta, loading, error, reload } = usePagedResource(fetchPage, query);

  // Search box: debounced, resets to page 1. `pushed` stops our own URL update from overwriting typing.
  const [text, setText] = useState(params.search);
  const [pushed, setPushed] = useState(params.search);
  const [seenUrlSearch, setSeenUrlSearch] = useState(params.search);
  if (params.search !== seenUrlSearch) {
    setSeenUrlSearch(params.search);
    if (params.search !== pushed) setText(params.search); // Back/Forward changed the URL
  }

  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed === params.search) return;
    const timer = setTimeout(() => {
      setPushed(trimmed);
      onParams({ search: trimmed, page: 1 });
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text, params.search, onParams]);

  return (
    <section aria-labelledby="farmer-list-heading" className="space-y-3">
      <h2 id="farmer-list-heading" className="text-lg font-bold text-secondary">
        Registered Farmers
      </h2>
      {/* Only the search field has a hint, so on a row the inputs are bottom-aligned (equal heights = equal tops). */}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:items-end">
        <TextField
          label="Search by mobile number"
          hint="Type the full mobile number."
          value={text}
          onChange={setText}
          type="search"
          inputMode="tel"
          maxLength={20}
          autoComplete="off"
        />
        <SelectField
          label="Order"
          value={params.order}
          options={[
            { value: "asc", label: "Oldest first" },
            { value: "desc", label: "Newest first" },
          ]}
          onChange={(order) => onParams({ order, page: 1 })}
        />
      </div>

      {error && (
        <div className="flex flex-wrap items-center gap-3">
          <FormMessage>Could not load the Farmers. {error}</FormMessage>
          <button type="button" className="btn btn-secondary" onClick={reload}>
            Try again
          </button>
        </div>
      )}

      {loading && items.length === 0 && !error && <p role="status">Loading Farmers…</p>}
      {!loading && !error && items.length === 0 && (
        <p>{params.search ? "No Farmer has this mobile number. Check that you typed the full number." : "No Farmers are registered yet."}</p>
      )}

      {items.length > 0 && (
        <div className="rt-container">
          <table className="responsive-table" aria-busy={loading}>
            <thead>
              <tr>
                <th scope="col">Mobile number</th>
                <th scope="col">Phone</th>
                <th scope="col">Registration</th>
                <th scope="col">Payment</th>
              </tr>
            </thead>
            <tbody>
              {items.map((farmer) => (
                <tr key={farmer.farmerId}>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      aria-current={selectedId === farmer.farmerId ? "true" : undefined}
                      onClick={() => onSelect(farmer.farmerId)}
                    >
                      {farmer.mobileNumber}
                    </button>
                  </td>
                  <td data-label="Phone">{phoneTypeLabel(farmer.phoneType)}</td>
                  <td data-label="Registration">
                    {farmer.registrationComplete ? (
                      <StatusChip tone="success">Registration complete</StatusChip>
                    ) : (
                      <StatusChip tone="warning">Consent not recorded</StatusChip>
                    )}
                  </td>
                  <td data-label="Payment">{farmer.bankDisbursementEligible ? "Bank and cash" : "Cash only"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        meta={meta}
        limit={params.limit}
        disabled={loading}
        onPageChange={(page) => onParams({ page })}
        onLimitChange={(limit) => onParams({ limit, page: 1 })}
      />
    </section>
  );
}
