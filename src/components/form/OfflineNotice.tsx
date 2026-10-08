import { useOnlineStatus } from "../../hooks/useOnlineStatus";

// Only Intakes work offline (REQ-NF-RELY-5.1). Everything else is read-only until back online.
export default function OfflineNotice() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <p role="status" className="rounded-md bg-accent-tint p-3">
      You are offline. What is already on screen stays visible, but changes need
      a connection.
    </p>
  );
}
