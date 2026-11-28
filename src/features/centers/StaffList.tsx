import { listStaff } from "../../api/centersApi";
import FormMessage from "../../components/form/FormMessage";
import Pagination from "../../components/form/Pagination";
import type { ListParams } from "../../hooks/useListParams";
import { usePagedResource } from "../../hooks/usePagedResource";
import { staffRoleLabel } from "./staffRoleLabel";

interface StaffListProps {
  centerId: string;
  params: ListParams;
  version: number;
  onParams: (changes: Record<string, string | number | null>) => void;
}

interface StaffQuery {
  centerId: string;
  page: number;
  limit: number;
  version: number;
}

const fetchPage = (query: StaffQuery, signal: AbortSignal) =>
  listStaff(query.centerId, query.page, query.limit, signal);

// Read-only, paged, ordered by username (REQ-NF-PERF-1.4). Never shows a password or hash.
export default function StaffList({ centerId, params, version, onParams }: StaffListProps) {
  const { items, meta, loading, error, reload } = usePagedResource(fetchPage, {
    centerId,
    page: params.page,
    limit: params.limit,
    version,
  });

  return (
    <section aria-labelledby="staff-heading" className="space-y-3">
      <h2 id="staff-heading" className="text-lg font-bold text-secondary">
        Staff/Admin accounts
      </h2>
      {error && (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <FormMessage>Could not load the accounts. {error}</FormMessage>
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {loading && items.length === 0 && !error && <p role="status">Loading accounts…</p>}
      {!loading && !error && items.length === 0 && <p>No Staff/Admin accounts yet.</p>}
      {items.length > 0 && (
        <table className="responsive-table" aria-busy={loading}>
          <thead>
            <tr>
              <th scope="col">Username</th>
              <th scope="col">Role</th>
            </tr>
          </thead>
          <tbody>
            {items.map((account) => (
              <tr key={account.staffId}>
                <td data-label="Username" className="min-w-0 [overflow-wrap:anywhere]">{account.username}</td>
                <td data-label="Role">{staffRoleLabel(account.role)}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
