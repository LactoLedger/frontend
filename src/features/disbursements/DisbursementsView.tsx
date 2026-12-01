import { useCallback, useMemo, useRef, useState } from "react";
import { listDisbursements } from "../../api/disbursementsApi";
import type { Disbursement } from "../../api/types";
import { useAuth } from "../../auth/useAuth";
import { useRole } from "../../auth/useRole";
import FormMessage from "../../components/form/FormMessage";
import OfflineNotice from "../../components/form/OfflineNotice";
import Pagination from "../../components/form/Pagination";
import SelectField from "../../components/form/SelectField";
import { useListParams } from "../../hooks/useListParams";
import { useOnlineStatus } from "../../hooks/useOnlineStatus";
import { usePagedResource } from "../../hooks/usePagedResource";
import FarmerCombobox from "../farmers/FarmerCombobox";
import { useFarmerLookup } from "../farmers/useFarmerLookup";
import DisbursementDetail from "./DisbursementDetail";
import DisbursementList from "./DisbursementList";
import { KNOWN_STATUSES, statusLabel } from "./disbursementStatus";
import NewDisbursementForm from "./NewDisbursementForm";
import ProofUploadStep from "./ProofUploadStep";
import { amountText } from "./labels";

interface Query {
  page: number;
  limit: number;
  status: string;
  farmerId: string;
}

// Invariant 8: only page, limit, status and farmerId are sent. The backend scopes by the caller's
// JWT, so no Collection Center id is ever in a URL or a body.
const requestPage = (query: Query, signal: AbortSignal) =>
  listDisbursements({
    page: query.page,
    limit: query.limit,
    status: query.status || undefined,
    farmerId: query.farmerId || undefined,
    signal,
  });

const STATUS_OPTIONS = KNOWN_STATUSES.map((value) => ({ value, label: statusLabel(value) }));

// /disbursements (E.4). List state lives in the URL: page, limit, status, farmer, and d (the
// selected Disbursement). Only an Admin sees the actions (UX only: the backend enforces roles;
// TBD-07 stays OPEN).
export default function DisbursementsView() {
  const { center } = useAuth();
  const { isAdmin } = useRole();
  const online = useOnlineStatus();
  const { params, update, searchParams } = useListParams();
  const rawStatus = searchParams.get("status") ?? "";
  const status = (KNOWN_STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : "";
  const farmerId = searchParams.get("farmer") ?? "";
  const selectedId = searchParams.get("d") ?? "";

  const lookup = useFarmerLookup(center?.collectionCenterId ?? null);
  const mobileById = useMemo(
    () => new Map(lookup.farmers.map((farmer) => [farmer.farmerId, farmer.mobileNumber])),
    [lookup.farmers],
  );

  // Records changed or created in this session are merged over the loaded copy (write responses
  // are smaller than reads) until a later list load succeeds.
  const [changed, setChanged] = useState<Record<string, Disbursement>>({});
  const fetchPage = useCallback(
    (query: Query, signal: AbortSignal) =>
      requestPage(query, signal).then((result) => {
        if (!signal.aborted) setChanged({});
        return result;
      }),
    [],
  );

  const { items, meta, loading, error, reload } = usePagedResource(fetchPage, {
    page: params.page,
    limit: params.limit,
    status,
    farmerId,
  });

  // Bumped on every record change and unknown outcome: the open detail panel re-reads the record.
  const [refreshCount, setRefreshCount] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [justCreated, setJustCreated] = useState<Disbursement | null>(null);
  const farmerFilterRef = useRef<HTMLInputElement | null>(null);

  const shownItems = items.map((item) =>
    changed[item.disbursementId] ? { ...item, ...changed[item.disbursementId] } : item,
  );
  const known = useMemo(() => {
    const byId = new Map<string, Disbursement>();
    for (const item of items) byId.set(item.disbursementId, item);
    for (const [id, record] of Object.entries(changed)) byId.set(id, { ...byId.get(id), ...record });
    return [...byId.values()];
  }, [items, changed]);

  function remember(record: Disbursement, reloadList: boolean) {
    setChanged((current) => ({
      ...current,
      [record.disbursementId]: { ...current[record.disbursementId], ...record },
    }));
    setRefreshCount((count) => count + 1);
    if (reloadList) reload();
  }

  // After an unknown outcome the Admin must see what the server really has for that Farmer.
  function showFarmerAndReload(id: string) {
    update({ farmer: id, page: 1 });
    setRefreshCount((count) => count + 1);
    reload();
  }

  const filterFarmer = farmerId
    ? { farmerId, mobileNumber: mobileById.get(farmerId) ?? "Farmer not in the saved list" }
    : null;

  return (
    <div className="space-y-6">
      <OfflineNotice />

      {isAdmin && !showForm && (
        <div>
          <button
            type="button"
            className="btn btn-primary w-full sm:w-auto"
            disabled={!online}
            onClick={() => {
              setJustCreated(null);
              setShowForm(true);
            }}
          >
            New Disbursement
          </button>
        </div>
      )}

      {isAdmin && showForm && (
        <NewDisbursementForm
          lookup={lookup}
          onCancel={() => setShowForm(false)}
          onUnknownOutcome={showFarmerAndReload}
          onCreated={(record) => {
            remember(record, true);
            setShowForm(false);
            setJustCreated(record);
          }}
        />
      )}

      {isAdmin && justCreated && (
        <section aria-label="New Disbursement recorded" className="space-y-3">
          <h2 className="text-lg font-bold text-primary">Disbursement recorded</h2>
          <FormMessage tone="success">
            Disbursement recorded for {amountText(justCreated)}. Next, upload the Proof of Payment.
          </FormMessage>
          <ProofUploadStep record={justCreated} onRecordChanged={(record) => remember(record, true)} />
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => setJustCreated(null)}>
            Do this later
          </button>
        </section>
      )}

      {selectedId && (
        <DisbursementDetail
          key={selectedId}
          id={selectedId}
          known={known}
          refreshCount={refreshCount}
          isAdmin={isAdmin}
          mobile={mobileById.get(known.find((item) => item.disbursementId === selectedId)?.farmerId ?? "") ?? null}
          onClose={() => update({ d: null })}
          onRecordChanged={remember}
          onShowHistory={(id) => update({ farmer: id, page: 1 })}
          onUnknownOutcome={showFarmerAndReload}
        />
      )}

      <section aria-labelledby="disbursement-list-heading" className="space-y-3">
        <h2 id="disbursement-list-heading" className="text-lg font-bold text-secondary">
          Disbursements
        </h2>
        {/* The Farmer filter label wraps, so the two stack until there is room for one line each (xl). */}
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
          {/* FarmerCombobox gives its label mb-1; match it so both inputs start at the same height. */}
          <div className="xl:[&_label]:mb-1">
          <SelectField
            label="Show"
            value={status}
            options={[{ value: "", label: "All" }, ...STATUS_OPTIONS]}
            onChange={(value) => update({ status: value, page: 1 })}
          />
          </div>
          <div>
            <FarmerCombobox
              label="Farmer filter (type the last digits of the mobile number)"
              farmers={lookup.farmers}
              status={lookup.status}
              lastRefreshedAt={lookup.lastRefreshedAt}
              onRefresh={() => void lookup.refresh()}
              value={filterFarmer}
              onSelect={(farmer) => update({ farmer: farmer.farmerId, page: 1 })}
              onClear={() => update({ farmer: null, page: 1 })}
              error={null}
              onBlur={() => undefined}
              inputRef={farmerFilterRef}
            />
            {farmerId && (
              <button type="button" className="btn btn-secondary mt-2 w-full sm:w-auto" onClick={() => update({ farmer: null, page: 1 })}>
                Clear Farmer filter
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <FormMessage>Could not load the Disbursements. {error}</FormMessage>
            <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={reload}>
              Try again
            </button>
          </div>
        )}
        {loading && items.length === 0 && !error && <p role="status">Loading Disbursements…</p>}
        {!loading && !error && items.length === 0 && <p>There are no Disbursements to show.</p>}

        <DisbursementList
          items={shownItems}
          mobileById={mobileById}
          selectedId={selectedId}
          loading={loading}
          onSelect={(id) => update({ d: id })}
        />

        <Pagination
          meta={meta}
          limit={params.limit}
          disabled={loading}
          onPageChange={(page) => update({ page })}
          onLimitChange={(limit) => update({ limit, page: 1 })}
        />
      </section>
    </div>
  );
}
