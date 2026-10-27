import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { farmerCache } from '../../farmers/farmerCache'
import { MOCK_FARMERS } from '../../../mocks/handlers'
import { server } from '../../../mocks/server'
import { renderApp, seedSession } from '../../../test/renderApp'
import { queue } from './queueStore'
import { makeRecord } from './queueTestUtils'

const INTAKES = '*/api/v1/intakes'
const created = () =>
  HttpResponse.json({ success: true, data: { nf: 0, snf: 0, payoutAmount: 0 }, error: null, meta: null }, { status: 201 })
const GOOD = MOCK_FARMERS[1].mobileNumber

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}
afterEach(() => setOnline(true))

const sendFails = () => server.use(http.post(INTAKES, () => HttpResponse.error()))

async function open(path = '/intake/new') {
  await seedSession()
  renderApp(path)
  return userEvent.setup()
}

describe('queue badge (REQ-NF-RELY-5.1, REQ-NF-USAB-4.1)', () => {
  it('says "All Intakes sent" when nothing is waiting', async () => {
    await open()
    expect(await screen.findByText(/All Intakes sent/)).toBeInTheDocument()
  })

  it('says how many are waiting, in words', async () => {
    sendFails()
    await queue.enqueue(makeRecord())
    await queue.enqueue(makeRecord())
    await open()
    expect(await screen.findByText(/2 waiting to send/)).toBeInTheDocument()
  })

  it('says how many need attention', async () => {
    await queue.enqueue(makeRecord({ status: 'failed', lastError: { code: 404, message: 'Farmer not found or consent not recorded.' } }))
    await open()
    expect(await screen.findByText(/1 need attention/)).toBeInTheDocument()
  })

  it('says "Sign in to send N Intakes" when the session cannot be used', async () => {
    server.use(http.get('*/api/v1/collection-centers', () => HttpResponse.error()))
    await queue.enqueue(makeRecord())
    await queue.enqueue(makeRecord())
    await seedSession('COLLECTION_CENTER_ADMIN', 60 * 60 * 1000, false)
    renderApp('/intake/new')
    expect(await screen.findByText(/Sign in to send 2 Intakes/)).toBeInTheDocument()
  })
})

describe('Saved Intakes panel (REQ-NF-RELY-5.1)', () => {
  it('shows plain-language statuses and the server values for sent Intakes', async () => {
    await queue.enqueue(
      makeRecord({
        status: 'synced',
        syncedAt: Date.now(),
        result: { nf: '1.50', snf: 2, payoutAmount: '00123.4500' },
      }),
    )
    await queue.enqueue(
      makeRecord({ status: 'failed', lastError: { code: 400, message: 'The measurements were not accepted.' } }),
    )
    await open()
    expect(await screen.findByText('Sent')).toBeInTheDocument()
    expect(screen.getByText(/NF 1.50, SNF 2, Payout amount 00123.4500/)).toBeInTheDocument()
    expect(screen.getByText('Needs attention')).toBeInTheDocument()
    expect(screen.getByText(/The measurements were not accepted/)).toBeInTheDocument()
  })

  it('shows "Waiting to send" for a pending Intake', async () => {
    sendFails()
    await queue.enqueue(makeRecord())
    await open()
    expect(await screen.findByText('Waiting to send')).toBeInTheDocument()
    expect(screen.getByText(/Farmer …4007 · 20 L/)).toBeInTheDocument()
  })

  it('requires confirmation before Discard, then removes the record', async () => {
    const record = makeRecord({ status: 'failed', lastError: { code: 400, message: 'The measurements were not accepted.' } })
    await queue.enqueue(record)
    const user = await open()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await user.click(await screen.findByRole('button', { name: 'Discard' }))
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/will NOT be recorded/))
    expect(await queue.get(record.idempotencyKey)).not.toBeNull()
    confirm.mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(async () => expect(await queue.get(record.idempotencyKey)).toBeNull())
  })

  it('"Try again" re-sends a failed Intake with the same key', async () => {
    const record = makeRecord({ status: 'failed', lastError: { code: 503, message: 'x' } })
    await queue.enqueue(record)
    const keys: (string | null)[] = []
    server.use(
      http.post(INTAKES, ({ request }) => {
        keys.push(request.headers.get('Idempotency-Key'))
        return created()
      }),
    )
    const user = await open()
    await user.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Sent')).toBeInTheDocument()
    expect(keys).toEqual([record.idempotencyKey])
  })

  it('"Retry sync" flushes pending Intakes', async () => {
    sendFails()
    await queue.enqueue(makeRecord())
    const user = await open()
    const button = await screen.findByRole('button', { name: 'Retry sync' })
    await screen.findByText('Waiting to send')
    server.use(http.post(INTAKES, () => created()))
    await user.click(button)
    expect(await screen.findByText('Sent')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry sync' })).not.toBeInTheDocument()
  })

  it('flushes automatically on the online event', async () => {
    sendFails()
    await queue.enqueue(makeRecord())
    await open()
    await screen.findByText('Waiting to send')
    server.use(http.post(INTAKES, () => created()))
    setOnline(true)
    expect(await screen.findByText('Sent')).toBeInTheDocument()
  })

  it('shows a held row for an Intake of another Collection Center and does not send it', async () => {
    let calls = 0
    server.use(
      http.post(INTAKES, () => {
        calls += 1
        return created()
      }),
    )
    await queue.enqueue(makeRecord({ collectionCenterId: 'other-center' }))
    await open()
    expect(
      await screen.findByText('Belongs to another Collection Center. Sign in with that account to send it.'),
    ).toBeInTheDocument()
    expect(calls).toBe(0)
  })
})

describe('saving, logout and login (REQ-NF-RELY-5.1, REQ-NF-RELY-5.2)', () => {
  it('queues a save made offline and sends it when back online', async () => {
    await seedSession()
    await farmerCache.replaceAll('mock-center-1', MOCK_FARMERS)
    setOnline(false)
    renderApp('/intake/new')
    await screen.findByText(/Farmer list updated/)
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox'), GOOD.slice(-4))
    await user.click(await screen.findByRole('option', { name: new RegExp(GOOD) }))
    await user.keyboard('20{Enter}28{Enter}4.5')
    await user.click(screen.getByRole('button', { name: 'Record intake' }))
    expect(await screen.findByText(/sent when you are back online/)).toBeInTheDocument()
    expect(await screen.findByText(/1 waiting to send/)).toBeInTheDocument()
    server.use(http.post(INTAKES, () => created()))
    setOnline(true)
    expect(await screen.findByText('Sent')).toBeInTheDocument()
    expect(await screen.findByText(/All Intakes sent/)).toBeInTheDocument()
  })

  it('a 401 on save keeps the Intake queued, and it is sent after login', async () => {
    let calls = 0
    server.use(
      http.post(INTAKES, () => {
        calls += 1
        return calls === 1 ? HttpResponse.json({ success: false, error: 'x' }, { status: 401 }) : created()
      }),
    )
    await seedSession()
    renderApp('/intake/new')
    await screen.findByText(/Farmer list updated/)
    const user = userEvent.setup()
    await user.type(screen.getByRole('combobox'), GOOD.slice(-4))
    await user.click(await screen.findByRole('option', { name: new RegExp(GOOD) }))
    await user.keyboard('20{Enter}28{Enter}4.5')
    await user.click(screen.getByRole('button', { name: 'Record intake' }))

    expect(await screen.findByRole('heading', { name: 'Staff/Admin Login' })).toBeInTheDocument()
    expect(await queue.list()).toHaveLength(1)
    expect(await screen.findByText(/Saved Intakes will be sent after you sign in/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Username'), 'demo-admin')
    await user.type(screen.getByLabelText('Password'), 'demo-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Sent')).toBeInTheDocument()
    expect(calls).toBe(2)
    expect(await queue.list()).toHaveLength(1)
  })

  it('logout with unsent Intakes asks first, keeps the queue, and clears the Farmer cache', async () => {
    sendFails()
    await queue.enqueue(makeRecord())
    await queue.enqueue(makeRecord())
    const user = await open()
    await screen.findByText(/2 waiting to send/)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(confirm).toHaveBeenCalledWith(
      '2 Intakes are saved on this device and not sent yet. They stay on this device and are sent after you sign in again. Log out anyway?',
    )
    expect(screen.queryByRole('heading', { name: 'Staff/Admin Login' })).not.toBeInTheDocument()

    confirm.mockReturnValue(true)
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('heading', { name: 'Staff/Admin Login' })).toBeInTheDocument()
    expect(await queue.list()).toHaveLength(2)
    await waitFor(async () => expect(await farmerCache.getMeta()).toBeNull())
  })

  it('logout with nothing unsent does not ask', async () => {
    const user = await open()
    await screen.findByText(/All Intakes sent/)
    const confirm = vi.spyOn(window, 'confirm')
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await screen.findByRole('heading', { name: 'Staff/Admin Login' })
    expect(confirm).not.toHaveBeenCalled()
  })

  it('the expired-session banner mentions saved Intakes only when the queue is non-empty', async () => {
    await queue.enqueue(makeRecord())
    await seedSession('COLLECTION_CENTER_STAFF', -1000)
    renderApp('/login')
    const banner = await screen.findByText(/Your session has ended/)
    await waitFor(() => expect(banner).toHaveTextContent('Saved Intakes will be sent after you sign in.'))
  })

  it('the banner has no queue sentence when nothing is saved', async () => {
    await seedSession('COLLECTION_CENTER_STAFF', -1000)
    renderApp('/login')
    const banner = await screen.findByText(/Your session has ended/)
    expect(within(banner.parentElement as HTMLElement).queryByText(/Saved Intakes will be sent/)).not.toBeInTheDocument()
  })
})
