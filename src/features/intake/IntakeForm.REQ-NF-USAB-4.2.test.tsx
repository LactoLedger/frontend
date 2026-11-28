import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../mocks/server'
import { MOCK_FARMERS } from '../../mocks/handlers'
import { renderApp, seedSession } from '../../test/renderApp'
import { farmerCache } from '../farmers/farmerCache'
import { armDrafts, clearDraft } from './intakeDraft'

const INTAKES = '*/api/v1/intakes'
// MOCK_FARMERS[1] has consent; MOCK_FARMERS[3] does not.
const GOOD = MOCK_FARMERS[1].mobileNumber
const NO_CONSENT = MOCK_FARMERS[3].mobileNumber
const last4 = (mobile: string) => mobile.slice(-4)

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

afterEach(() => {
  setOnline(true)
  clearDraft() // the in-memory draft is module state: do not leak it between tests
  armDrafts()
})

const created = (record: Record<string, unknown> = { nf: 0, snf: 0, payoutAmount: 0 }) =>
  HttpResponse.json({ success: true, data: record, error: null, meta: null }, { status: 201 })

function countingIntakes(respond: () => Response | Promise<Response> = () => created()) {
  const counter = { calls: 0 }
  server.use(
    http.post(INTAKES, () => {
      counter.calls += 1
      return respond()
    }),
  )
  return counter
}

async function openForm() {
  await seedSession()
  renderApp('/intake/new')
  await screen.findByText(/Farmer list updated/)
  return userEvent.setup()
}

const field = (label: string) => screen.getByLabelText(label)
const farmerBox = () => screen.getByRole('combobox')

async function pickFarmer(user: ReturnType<typeof userEvent.setup>, mobile = GOOD) {
  await user.type(farmerBox(), last4(mobile))
  await user.click(await screen.findByRole('option', { name: new RegExp(mobile) }))
}

async function fillMeasurements(user: ReturnType<typeof userEvent.setup>) {
  await user.type(field('Milk volume (liters)'), '20')
  await user.type(field('LR (lactometer reading)'), '28')
  await user.type(field('Fat %'), '4.5')
}

const save = () => screen.getByRole('button', { name: 'Record intake' })

describe('IntakeForm validation (REQ-NF-USAB-4.2, REQ-FUNC-PRICE.7)', () => {
  it('shows an invalid Fat % directly under the field, wired with aria-describedby, and sends nothing', async () => {
    const counter = countingIntakes()
    const user = await openForm()
    await pickFarmer(user)
    await user.type(field('Milk volume (liters)'), '20')
    await user.type(field('LR (lactometer reading)'), '28')
    await user.type(field('Fat %'), '-1')
    await user.click(save())
    const fat = field('Fat %')
    expect(fat).toHaveAttribute('aria-invalid', 'true')
    expect(fat).toHaveAccessibleDescription('Fat % must be between 0 and 100.')
    expect(counter.calls).toBe(0)

    await user.clear(fat)
    await user.type(fat, '100.01')
    expect(fat).toHaveAccessibleDescription('Fat % must be between 0 and 100.')
    await user.click(save())
    expect(counter.calls).toBe(0)
  })

  it('clears the error as soon as the value is fixed', async () => {
    const user = await openForm()
    const fat = field('Fat %')
    await user.type(fat, '101')
    await user.tab()
    expect(fat).toHaveAttribute('aria-invalid', 'true')
    await user.clear(fat)
    await user.type(fat, '45')
    expect(fat).not.toHaveAttribute('aria-invalid')
    expect(fat).not.toHaveAccessibleDescription(/Fat/)
  })

  it('focuses the first invalid field on submit', async () => {
    const user = await openForm()
    await user.click(save())
    expect(farmerBox()).toHaveFocus()
    expect(farmerBox()).toHaveAccessibleDescription('Choose a Farmer from the list.')
    await pickFarmer(user)
    await user.click(save())
    expect(field('Milk volume (liters)')).toHaveFocus()
  })

  it('clears the Farmer error after a pick and moves focus to Milk volume', async () => {
    const user = await openForm()
    await user.click(save())
    expect(screen.getByText('Choose a Farmer from the list.')).toBeInTheDocument()
    await pickFarmer(user)
    expect(screen.queryByText('Choose a Farmer from the list.')).not.toBeInTheDocument()
    expect(field('Milk volume (liters)')).toHaveFocus()
  })

  it('uses text inputs with a decimal keypad, not type=number', async () => {
    await openForm()
    for (const label of ['Milk volume (liters)', 'LR (lactometer reading)', 'Fat %']) {
      const input = field(label)
      expect(input).toHaveAttribute('type', 'text')
      expect(input).toHaveAttribute('inputmode', 'decimal')
      expect(input).toHaveAttribute('autocomplete', 'off')
    }
  })
})

describe('IntakeForm submission', () => {
  it('shows the Collection Center and never a payout preview before saving (REQ-NF-USAB-4.3)', async () => {
    const user = await openForm()
    expect(screen.getByText('Recording for Demo Collection Center')).toBeInTheDocument()
    await pickFarmer(user)
    await fillMeasurements(user)
    expect(screen.queryByText(/payout|NF|SNF|estimate/i)).not.toBeInTheDocument()
  })

  it('completes the happy path on one route inside the shell (REQ-NF-USAB-4.3)', async () => {
    const counter = countingIntakes()
    const user = await openForm()
    await pickFarmer(user) // type 4 digits + 1 tap
    // focus moved to volume after choosing; Enter moves to the next fields
    await user.keyboard('20{Enter}28{Enter}4.5')
    await user.click(save()) // 1 tap
    expect(await screen.findByRole('heading', { name: 'Intake saved' })).toBeInTheDocument()
    expect(counter.calls).toBe(1)
    expect(screen.getByRole('link', { name: 'Milk Intake' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { name: 'Record milk intake' })).toBeInTheDocument()
  })

  it('sends exactly one request for a double tap on Save', async () => {
    const counter = countingIntakes(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80))
      return created()
    })
    const user = await openForm()
    await pickFarmer(user)
    await fillMeasurements(user)
    await user.dblClick(save())
    await screen.findByRole('heading', { name: 'Intake saved' })
    expect(counter.calls).toBe(1)
  })

  it('shows the server values exactly as received, focuses the confirmation, and can record another', async () => {
    countingIntakes(() => created({ nf: '1.50', snf: 2, payoutAmount: '00123.4500' }))
    const user = await openForm()
    await pickFarmer(user)
    await fillMeasurements(user)
    await user.click(save())
    const heading = await screen.findByRole('heading', { name: 'Intake saved' })
    await waitFor(() => expect(heading).toHaveFocus())
    const card = heading.closest('section') as HTMLElement
    expect(within(card).getByText('Calculated by the server')).toBeInTheDocument()
    expect(within(card).getByText('1.50')).toBeInTheDocument()
    expect(within(card).getByText('2')).toBeInTheDocument()
    expect(within(card).getByText('00123.4500')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Record another Intake' }))
    await waitFor(() => expect(farmerBox()).toHaveFocus())
    expect(farmerBox()).toHaveValue('')
    expect(field('Fat %')).toHaveValue('')
  })

  it('tells staff not to re-enter an Intake whose response could not be read', async () => {
    server.use(http.post(INTAKES, () => new HttpResponse('', { status: 201 })))
    const user = await openForm()
    await pickFarmer(user)
    await fillMeasurements(user)
    await user.click(save())
    expect(await screen.findByText(/Do not enter it again/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Record another Intake' })).toBeInTheDocument()
  })

  it('puts a 404 on the Farmer field', async () => {
    server.use(
      http.post(INTAKES, () =>
        HttpResponse.json({ success: false, error: 'Farmer not found or registration incomplete' }, { status: 404 }),
      ),
    )
    const user = await openForm()
    await pickFarmer(user)
    await fillMeasurements(user)
    await user.click(save())
    await waitFor(() =>
      expect(farmerBox()).toHaveAccessibleDescription(/not found or has no consent recorded/),
    )
  })

  it('shows the 403 message at form level', async () => {
    server.use(http.post(INTAKES, () => HttpResponse.json({ success: false, error: 'x' }, { status: 403 })))
    const user = await openForm()
    await pickFarmer(user)
    await fillMeasurements(user)
    await user.click(save())
    expect(await screen.findByText('You cannot record Intakes for this Collection Center.')).toBeInTheDocument()
  })

  it('saves on the device and says it will be sent automatically on a network failure (REQ-NF-RELY-5.1)', async () => {
    server.use(http.post(INTAKES, () => HttpResponse.error()))
    const user = await openForm()
    await pickFarmer(user)
    await fillMeasurements(user)
    await user.click(save())
    const heading = await screen.findByRole('heading', { name: 'Saved on this device' })
    await waitFor(() => expect(heading).toHaveFocus())
    expect(screen.getByText('Saved on this device. It will be sent automatically.')).toBeInTheDocument()
    expect(await screen.findByText('Waiting to send')).toBeInTheDocument()
  })

  it('sends nothing offline and says it is saved on the device (REQ-NF-RELY-5.1)', async () => {
    const counter = countingIntakes()
    const user = await openForm()
    await pickFarmer(user)
    await fillMeasurements(user)
    setOnline(false)
    await user.click(save())
    expect(
      await screen.findByText('Saved on this device. It will be sent when you are back online.'),
    ).toBeInTheDocument()
    expect(counter.calls).toBe(0)
    expect(screen.queryByText(/arrives in the next update/)).not.toBeInTheDocument()
  })

  it('restores typed values after the session expires while typing (REQ-NF-USAB-4.3)', async () => {
    // The expiry is driven by a fake clock, not by wall time: typing can take any amount of real time on a slow
    // machine, and the session still ends exactly after the values were typed.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true })
    try {
      await seedSession('COLLECTION_CENTER_ADMIN', 60 * 60 * 1000)
      renderApp('/intake/new')
      await screen.findByText(/Farmer list updated/)
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
      await pickFarmer(user)
      await fillMeasurements(user)
      expect(field('Fat %')).toHaveValue('4.5')

      await act(async () => {
        await vi.advanceTimersByTimeAsync(60 * 60 * 1000 + 1000)
      })
      expect(await screen.findByRole('heading', { name: 'Staff/Admin Login' }, { timeout: 4000 })).toBeInTheDocument()
      await user.type(screen.getByLabelText('Username'), 'demo-admin')
      await user.type(screen.getByLabelText('Password'), 'demo-password')
      await user.click(screen.getByRole('button', { name: 'Sign in' }))

      await screen.findByRole('heading', { name: 'Record milk intake' })
      expect(farmerBox()).toHaveValue(GOOD)
      expect(field('Milk volume (liters)')).toHaveValue('20')
      expect(field('LR (lactometer reading)')).toHaveValue('28')
      expect(field('Fat %')).toHaveValue('4.5')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Farmer combobox (REQ-FUNC-FARMCC.2)', () => {
  it('finds a Farmer by the last 4 digits and selects by keyboard', async () => {
    const user = await openForm()
    await user.type(farmerBox(), last4(GOOD))
    expect(farmerBox()).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{ArrowDown}')
    const option = screen.getByRole('option', { name: new RegExp(GOOD) })
    expect(farmerBox()).toHaveAttribute('aria-activedescendant', option.id)
    await user.keyboard('{Enter}')
    expect(farmerBox()).toHaveValue(GOOD)
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument()
    expect(field('Milk volume (liters)')).toHaveFocus()
    expect(screen.queryByText(MOCK_FARMERS[1].farmerId)).not.toBeInTheDocument()
  })

  it('closes the list with Escape and clears the choice with Change', async () => {
    const user = await openForm()
    await user.type(farmerBox(), last4(GOOD))
    await user.keyboard('{Escape}')
    expect(farmerBox()).toHaveAttribute('aria-expanded', 'false')
    await user.clear(farmerBox())
    await pickFarmer(user)
    await user.click(screen.getByRole('button', { name: 'Change' }))
    expect(farmerBox()).toHaveFocus()
    await user.type(farmerBox(), last4(GOOD))
    expect(await screen.findByRole('option', { name: new RegExp(GOOD) })).toBeInTheDocument()
  })

  it('shows a Farmer without consent as disabled and cannot select them', async () => {
    const user = await openForm()
    await user.type(farmerBox(), last4(NO_CONSENT))
    const option = await screen.findByRole('option', { name: new RegExp(NO_CONSENT) })
    expect(option).toHaveAttribute('aria-disabled', 'true')
    expect(within(option).getByText('Consent not recorded')).toBeInTheDocument()
    await user.click(option)
    expect(farmerBox()).toHaveValue(last4(NO_CONSENT))
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument()
  })

  it('works offline from the cached list without any network call', async () => {
    await seedSession()
    await farmerCache.replaceAll('mock-center-1', MOCK_FARMERS)
    setOnline(false)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    renderApp('/intake/new')
    await screen.findByText(/Farmer list updated/)
    const user = userEvent.setup()
    await user.type(farmerBox(), last4(GOOD))
    expect(await screen.findByRole('option', { name: new RegExp(GOOD) })).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('says the list is not loaded when offline with no cache', async () => {
    await seedSession()
    setOnline(false)
    renderApp('/intake/new')
    expect(
      await screen.findByText('Farmer list not loaded. Connect once to download it.'),
    ).toBeInTheDocument()
  })
})

describe('Farmer list download failure', () => {
  it('Online with no cache: a failed download is reported, not "connect once", and no server text is shown', async () => {
    await seedSession()
    server.use(http.get('*/api/v1/farmers', () => HttpResponse.json({ success: false, data: null, error: 'Invalid request', meta: null }, { status: 400 })))
    renderApp('/intake/new')
    expect(
      await screen.findByText('Could not download the Farmer list. Tap Refresh to try again.'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Connect once/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Invalid request/)).not.toBeInTheDocument()
  })
})

describe('Farmer cache cleanup (REQ-FUNC-AUTH.5)', () => {
  it('logout clears the Farmer cache', async () => {
    const user = await openForm()
    expect(await farmerCache.getMeta()).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await screen.findByRole('heading', { name: 'Staff/Admin Login' })
    await waitFor(async () => expect(await farmerCache.getMeta()).toBeNull())
    expect(await farmerCache.getAll()).toEqual([])
  })
})
