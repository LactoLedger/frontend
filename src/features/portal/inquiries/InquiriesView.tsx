import { listPortalInquiries } from '../../../api/portalApi'
import FormMessage from '../../../components/form/FormMessage'
import OfflineNotice from '../../../components/form/OfflineNotice'
import Pagination from '../../../components/form/Pagination'
import { useListParams } from '../../../hooks/useListParams'
import { usePagedResource } from '../../../hooks/usePagedResource'
import InquiryForm from './InquiryForm'
import PortalInquiryList from './PortalInquiryList'

// Only page and limit are sent (REQ-FUNC-PORTAL.10).
const fetchPage = (query: { page: number; limit: number }, signal: AbortSignal) =>
  listPortalInquiries({ page: query.page, limit: query.limit, signal })

export default function InquiriesView() {
  const { params, update } = useListParams()
  const { items, meta, loading, error, reload } = usePagedResource(fetchPage, {
    page: params.page,
    limit: params.limit,
  })

  // A new Inquiry is newest, so it is on page 1.
  function handleSent() {
    if (params.page === 1) reload()
    else update({ page: 1 })
  }

  return (
    <>
      <OfflineNotice />
      <section aria-labelledby="send-inquiry-heading" className="space-y-3">
        <h2 id="send-inquiry-heading" className="text-lg font-bold text-secondary">
          Send an Inquiry
        </h2>
        <InquiryForm onSent={handleSent} onUnknownOutcome={reload} />
      </section>
      <section aria-labelledby="past-inquiries-heading" className="space-y-3">
        <h2 id="past-inquiries-heading" className="text-lg font-bold text-secondary">
          Your past Inquiries
        </h2>
        {error && (
          <div className="space-y-2">
            <FormMessage>{`Could not load your Inquiries. ${error}`}</FormMessage>
            <button type="button" className="btn btn-secondary" onClick={reload}>
              Try again
            </button>
          </div>
        )}
        {loading && items.length === 0 && !error && <p role="status">Loading your Inquiries…</p>}
        {!loading && !error && items.length === 0 && <p>You have not sent any Inquiries yet.</p>}
        <PortalInquiryList inquiries={items} loading={loading} />
        <Pagination
          meta={meta}
          limit={params.limit}
          disabled={loading}
          onPageChange={(page) => update({ page })}
          onLimitChange={(limit) => update({ limit, page: 1 })}
        />
      </section>
    </>
  )
}
