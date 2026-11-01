import { listReceipts } from '../../../api/portalApi'
import FormMessage from '../../../components/form/FormMessage'
import OfflineNotice from '../../../components/form/OfflineNotice'
import Pagination from '../../../components/form/Pagination'
import { useListParams } from '../../../hooks/useListParams'
import { usePagedResource } from '../../../hooks/usePagedResource'
import ReceiptList from './ReceiptList'

// Only page and limit are sent (REQ-FUNC-PORTAL.10): the backend takes the Farmer from the token.
const fetchPage = (query: { page: number; limit: number }, signal: AbortSignal) =>
  listReceipts({ page: query.page, limit: query.limit, signal })

export default function ReceiptsView() {
  const { params, update } = useListParams()
  const { items, meta, loading, error, reload } = usePagedResource(fetchPage, {
    page: params.page,
    limit: params.limit,
  })

  return (
    <>
      <OfflineNotice />
      <p className="page-subtitle">A copy of the SMS Receipt sent for each milk delivery.</p>
      {error && (
        <div className="space-y-2">
          <FormMessage>{`Could not load your receipts. ${error}`}</FormMessage>
          <button type="button" className="btn btn-secondary" onClick={reload}>
            Try again
          </button>
        </div>
      )}
      {loading && items.length === 0 && !error && <p role="status">Loading your receipts…</p>}
      {!loading && !error && items.length === 0 && (
        <p>You have no receipts yet. A receipt appears here after each milk delivery recorded for you.</p>
      )}
      <ReceiptList receipts={items} loading={loading} />
      <Pagination
        meta={meta}
        limit={params.limit}
        disabled={loading}
        onPageChange={(page) => update({ page })}
        onLimitChange={(limit) => update({ limit, page: 1 })}
      />
    </>
  )
}
