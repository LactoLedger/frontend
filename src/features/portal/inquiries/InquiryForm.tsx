import { useState } from 'react'
import { submitInquiry } from '../../../api/portalApi'
import { isApiError } from '../../../api/errors'
import FormMessage from '../../../components/form/FormMessage'
import TextAreaField from '../../../components/form/TextAreaField'
import { useOnlineStatus } from '../../../hooks/useOnlineStatus'
import { useSubmitGuard } from '../../../hooks/useSubmitGuard'
import { classifyWriteError } from '../../shared/writeOutcome'
import { INQUIRY_MAX_CHARACTERS, toInquiryBody, validateInquiryText } from './inquiryTextValidation'

interface Props {
  onSent: () => void
  /** The Inquiry may or may not have been saved: the parent reloads the list. */
  onUnknownOutcome: () => void
}

// Text only (decision D3): no category and no Collection Center choice; the server derives the center.
export default function InquiryForm({ onSent, onUnknownOutcome }: Props) {
  const online = useOnlineStatus()
  const { submitting, run } = useSubmitGuard()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setMessage(null)
    const problem = validateInquiryText(text)
    setError(problem)
    if (problem) return
    await run(async () => {
      try {
        await submitInquiry(toInquiryBody(text).inquiryText)
        setText('')
        setMessage({
          tone: 'success',
          text: 'Your Inquiry was sent to your Collection Center. The reply will appear below and will also be sent to you by SMS.',
        })
        onSent()
      } catch (caught) {
        const status = isApiError(caught) ? caught.status : undefined
        // The backend has NO duplicate protection (TBD-36 item 5): two identical posts create two
        // Inquiries. So after an unknown outcome we never resend by ourselves: the Farmer checks
        // the list (reloaded below) first. The typed text is kept.
        if (classifyWriteError(caught) === 'unknown') {
          setMessage({
            tone: 'error',
            text: "We could not confirm that your Inquiry was sent. Check 'Your past Inquiries' below before sending it again.",
          })
          onUnknownOutcome()
        } else if (status === 400) {
          setMessage({ tone: 'error', text: 'Your Inquiry was not accepted. Check the text and try again.' })
        } else if (status === 403) {
          setMessage({ tone: 'error', text: 'You cannot send an Inquiry from this sign-in.' })
        } else {
          setMessage({ tone: 'error', text: 'Your Inquiry could not be sent. Try again later.' })
        }
      }
    })
  }

  return (
    <form noValidate onSubmit={(event) => void handleSubmit(event)} className="card space-y-3 p-4">
      <TextAreaField
        label="Your question or problem"
        value={text}
        onChange={(value) => {
          setText(value)
          if (error) setError(validateInquiryText(value))
        }}
        error={error}
        maxCharacters={INQUIRY_MAX_CHARACTERS}
        hint="Tell us what you need. Your Collection Center will reply."
        disabled={!online}
      />
      <p className="text-sm text-secondary">Your Inquiry goes to your own Collection Center automatically.</p>
      <FormMessage tone={message?.tone}>{message?.text}</FormMessage>
      <button type="submit" className="btn btn-primary" disabled={submitting || !online}>
        {submitting ? 'Sending…' : 'Send Inquiry'}
      </button>
    </form>
  )
}
