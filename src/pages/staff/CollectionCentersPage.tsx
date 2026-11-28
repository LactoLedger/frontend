import { useState } from "react";
import { useAuth } from "../../auth/useAuth";
import { useRole } from "../../auth/useRole";
import ManageTabs from "../../components/shell/ManageTabs";
import OfflineNotice from "../../components/form/OfflineNotice";
import CreateCenterForm from "../../features/centers/CreateCenterForm";
import CreateStaffForm from "../../features/centers/CreateStaffForm";
import StaffList from "../../features/centers/StaffList";
import { useListParams } from "../../hooks/useListParams";

// Route: /collection-centers (SRS §4.1, E.3). Only an Admin sees the create forms (UX only,
// TBD-07): the backend still enforces ADR-0006 D5.
export default function CollectionCentersPage() {
  const { center, refreshCenter, centerNotice } = useAuth();
  const { isAdmin } = useRole();
  const { params, update } = useListParams();
  const [version, setVersion] = useState(0);

  return (
    <main className="!mx-0 !max-w-6xl space-y-6">
      <div>
        <h1 className="page-title">Collection Centers</h1>
        <p className="page-subtitle">Manage Collection Center records.</p>
      </div>
      <ManageTabs />
      <OfflineNotice />

      <section aria-labelledby="own-center-heading" className="space-y-1">
        <h2 id="own-center-heading" className="text-lg font-bold text-secondary">
          Your Collection Center
        </h2>
        {center ? (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4">
            <dt className="font-medium">Name</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">{center.name}</dd>
            <dt className="font-medium">Region</dt>
            <dd className="min-w-0 [overflow-wrap:anywhere]">{center.region}</dd>
          </dl>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <p className="min-w-0 break-words">Collection Center not loaded yet{centerNotice ? `: ${centerNotice}` : ""}</p>
            <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => void refreshCenter()}>
              Try again
            </button>
          </div>
        )}
      </section>

      {center && (
        <StaffList centerId={center.collectionCenterId} params={params} version={version} onParams={update} />
      )}

      {isAdmin ? (
        center && (
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2 xl:items-start">
            <CreateStaffForm centerId={center.collectionCenterId} onCreated={() => setVersion((v) => v + 1)} />
            <CreateCenterForm />
          </div>
        )
      ) : (
        <p className="rounded-md bg-primary-tint p-3">
          Only a Collection Center Admin can add accounts or register Collection Centers.
        </p>
      )}
    </main>
  );
}
