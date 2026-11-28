import { useMemo, useState } from "react";
import { listInquiries } from "../../api/inquiriesApi";
import type { Inquiry } from "../../api/types";
import FormMessage from "../../components/form/FormMessage";
import Pagination from "../../components/form/Pagination";
import StatusChip from "../../components/form/StatusChip";
import { useAuth } from "../../auth/useAuth";
import { useRole } from "../../auth/useRole";
import { useListParams } from "../../hooks/useListParams";
import { usePagedResource } from "../../hooks/usePagedResource";
import { useFarmerLookup } from "../farmers/useFarmerLookup";
import { formatTime } from "../farmers/management/labels";
import ReplyComposer from "./ReplyComposer";

// Invariant 8: ONLY page and limit are sent. The backend scopes by the caller's JWT and the list is
// rendered exactly as returned: no Collection Center id, no client-side filtering, no merging.
const fetchPage = (query: { page: number; limit: number }, signal: AbortSignal) =>
  listInquiries({ page: query.page, limit: query.limit, signal });

// TBD-17: status values are undecided, so "Replied" / "Open" is derived on the client from replyText.
const isReplied = (inquiry: Inquiry) => Boolean(inquiry.replyText);

export default function InquiryList() {
  const { center } = useAuth();
  const { isAdmin } = useRole();
  const { params, update } = useListParams();
  const { items, meta, loading, error, reload } = usePagedResource(fetchPage, {
    page: params.page,
    limit: params.limit,
  });
  const lookup = useFarmerLookup(center?.collectionCenterId ?? null);
  const mobileById = useMemo(
    () => new Map(lookup.farmers.map((farmer) => [farmer.farmerId, farmer.mobileNumber])),
    [lookup.farmers],
  );

  // Replies saved in this session, shown in place of the loaded item.
  const [replied, setReplied] = useState<Record<string, Inquiry>>({});
  const [notices, setNotices] = useState<Record<string, boolean>>({});

  return (
    <section aria-labelledby="inquiry-list-heading" className="space-y-3">
      <h2 id="inquiry-list-heading" className="text-lg font-bold text-secondary">
        Inquiries from Farmers
      </h2>
      {error && (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <FormMessage>Could not load the Inquiries. {error}</FormMessage>
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {loading && items.length === 0 && !error && <p role="status">Loading Inquiries…</p>}
      {!loading && !error && items.length === 0 && <p>There are no Inquiries yet.</p>}

      <ul className="space-y-3" aria-busy={loading}>
        {items.map((loadedItem) => {
          const inquiry = replied[loadedItem.inquiryId] ?? loadedItem;
          const done = isReplied(inquiry);
          return (
            <li key={loadedItem.inquiryId} className="space-y-2 card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 break-words font-medium">
                  Farmer {mobileById.get(inquiry.farmerId) ?? "not in the saved list"}
                </p>
                {done ? <StatusChip tone="success">Replied</StatusChip> : <StatusChip tone="warning">Open</StatusChip>}
              </div>
              <p className="text-sm text-secondary">Submitted {formatTime(inquiry.submissionTimestamp)}</p>
              <p className="max-w-3xl [overflow-wrap:anywhere]">{inquiry.inquiryText}</p>
              {done && (
                <div className="min-w-0 max-w-3xl rounded-md bg-primary-tint p-3">
                  <p className="text-sm text-secondary">Reply sent {formatTime(inquiry.replyTimestamp)}</p>
                  <p className="[overflow-wrap:anywhere]">{inquiry.replyText}</p>
                </div>
              )}
              {notices[loadedItem.inquiryId] && (
                <FormMessage tone="success">Reply saved. The SMS will be sent.</FormMessage>
              )}
              {!done && isAdmin && (
                <ReplyComposer
                  inquiryId={loadedItem.inquiryId}
                  onUnknownOutcome={reload}
                  onReplied={(updated) => {
                    setReplied((current) => ({ ...current, [loadedItem.inquiryId]: updated }));
                    setNotices((current) => ({ ...current, [loadedItem.inquiryId]: true }));
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>

      <Pagination
        meta={meta}
        limit={params.limit}
        disabled={loading}
        onPageChange={(page) => update({ page })}
        onLimitChange={(limit) => update({ limit, page: 1 })}
      />
    </section>
  );
}
