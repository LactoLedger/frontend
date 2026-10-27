import { useCallback, useState } from "react";
import type { FarmerRecord } from "../../api/types";
import ManageTabs from "../../components/shell/ManageTabs";
import OfflineNotice from "../../components/form/OfflineNotice";
import { useAuth } from "../../auth/useAuth";
import { farmerCache } from "../../features/farmers/farmerCache";
import FarmerDetailPanel from "../../features/farmers/management/FarmerDetailPanel";
import { FARMER_LIST_DEFAULTS } from "../../features/farmers/management/farmerListConfig";
import FarmerList from "../../features/farmers/management/FarmerList";
import RegisterFarmerForm from "../../features/farmers/management/RegisterFarmerForm";
import { useListParams } from "../../hooks/useListParams";

// Route: /farmers (SRS §4.1, E.3). Staff and Admin may do every Farmer action (TBD-07);
// the backend decides, this page only hides nothing and handles a 403 gracefully.
export default function FarmersPage() {
  const { center } = useAuth();
  const { params, update, searchParams } = useListParams(FARMER_LIST_DEFAULTS);
  const [version, setVersion] = useState(0);
  const selectedId = searchParams.get("farmer");
  const centerId = center?.collectionCenterId ?? null;

  // After a registration or consent: the Intake form can find the Farmer (and see the consent)
  // without waiting for a refresh of the saved Farmer list.
  const handleChanged = useCallback(
    (record: FarmerRecord) => {
      if (centerId && record.mobileNumber) {
        void farmerCache
          .upsert(centerId, {
            farmerId: record.farmerId,
            mobileNumber: record.mobileNumber,
            registrationComplete: record.registrationComplete,
          })
          .catch(() => undefined);
      }
      setVersion((current) => current + 1);
    },
    [centerId],
  );

  return (
    <main className="!mx-0 !max-w-6xl space-y-6">
      <div>
        <h1 className="page-title">Farmers</h1>
        <p className="page-subtitle">Manage Farmer registrations.</p>
      </div>
      <ManageTabs />
      <OfflineNotice />
      <FarmerList
        params={params}
        version={version}
        selectedId={selectedId}
        onParams={update}
        onSelect={(farmerId) => update({ farmer: farmerId })}
      />
      {selectedId && (
        <FarmerDetailPanel
          key={selectedId}
          farmerId={selectedId}
          onClose={() => update({ farmer: null })}
          onChanged={handleChanged}
        />
      )}
      <RegisterFarmerForm onChanged={handleChanged} />
    </main>
  );
}
