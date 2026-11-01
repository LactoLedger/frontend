import type { Inquiry } from '../../../api/types'
import StatusChip from '../../../components/form/StatusChip'
import { formatPortalTime } from '../portalDateTime'

// TBD-17: `status` is never used. "Replied" is decided by the presence of replyText, like the Staff
// inbox. Only the known fields are rendered; no id and no status text is shown (ids are React keys).
export default function PortalInquiryList({ inquiries, loading }: { inquiries: Inquiry[]; loading: boolean }) {
  return (
    <ul className="space-y-3" aria-busy={loading}>
      {inquiries.map((inquiry) => {
        const replied = Boolean(inquiry.replyText)
        return (
          <li key={inquiry.inquiryId} className="card space-y-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-secondary">Sent {formatPortalTime(inquiry.submissionTimestamp)}</p>
              {replied ? (
                <StatusChip tone="success">Replied</StatusChip>
              ) : (
                <StatusChip tone="warning">Waiting for a reply</StatusChip>
              )}
            </div>
            <p className="whitespace-pre-line">{inquiry.inquiryText}</p>
            {replied && (
              <div className="rounded-md bg-primary-tint p-3">
                <p className="text-sm text-secondary">Reply received {formatPortalTime(inquiry.replyTimestamp)}</p>
                <p className="whitespace-pre-line">{inquiry.replyText}</p>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
