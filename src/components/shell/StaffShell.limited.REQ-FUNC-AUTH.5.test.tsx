import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { farmerCache } from '../../features/farmers/farmerCache'
import { queue } from '../../features/intake/queue/queueStore'
import { makeRecord } from '../../features/intake/queue/queueTestUtils'
import { MOCK_FARMERS } from '../../mocks/handlers'
import { server } from '../../mocks/server'
import { currentLocation, renderApp, seedSession } from '../../test/renderApp'

const GOOD = MOCK_FARMERS[1].mobileNumber
const BANNER =
  /Your sign-in has expired\. You can keep recording Intakes\. They will be sent after you sign in again\./

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}
afterEach(() => setOnline(true))

async function openLimited(path = '/intake/new') {
  await seedSession('COLLECTION_CENTER_STAFF', -10)
  await farmerCache.replaceAll('mock-center-1', MOCK_FARMERS)
  setOnline(false)
  renderApp(path)
}

async function enterIntake(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByText(/Farmer list updated/)
  await user.type(screen.getByRole('combobox'), GOOD.slice(-4))
  await user.click(await screen.findByRole('option', { name: new RegExp(GOOD) }))
  await user.keyboard('20{Enter}28{Enter}4.5')
  await user.click(screen.getByRole('button', { name: 'Record intake' }))
}

describe('limited mode in the Staff shell (REQ-FUNC-AUTH.5, REQ-NF-RELY-5.1)', () => {
  it('shows the banner offline without a button, and only the Intake nav item', async () => {
    await openLimited()
    expect(await screen.findByText(BANNER)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign in to send' })).not.toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(nav.querySelectorAll('a')).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Milk Intake' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Farmers' })).not.toBeInTheDocument()
  })

  it.each(['/farmers', '/collection-centers', '/disbursements', '/inquiries'])(
    'redirects %s to /intake/new while limited',
    async (path) => {
      await openLimited(path)
      await screen.findByText(BANNER)
      await waitFor(() => expect(currentLocation()).toBe('/intake/new'))
    },
  )

  it('shows "Sign in to send" once online and does not log out by itself', async () => {
    await openLimited()
    await screen.findByText(BANNER)
    setOnline(true)
    const button = await screen.findByRole('button', { name: 'Sign in to send' })
    expect(button).toHaveClass('btn') // .btn has min-height 44px (index.css)
    expect(screen.getByText(BANNER)).toBeInTheDocument()
    expect(currentLocation()).toBe('/intake/new')
  })

  it('"Sign in to send" goes to /login', async () => {
    await openLimited()
    await screen.findByText(BANNER)
    setOnline(true)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Sign in to send' }))
    expect(await screen.findByRole('heading', { name: 'Staff/Admin Login' })).toBeInTheDocument()
    expect(currentLocation()).toBe('/login')
  })

  it('saves an Intake offline in limited mode, makes no API call, and the badge asks to sign in', async () => {
    const calls: string[] = []
    server.use(
      http.post('*/api/v1/intakes', () => {
        calls.push('intakes')
        return HttpResponse.json({}, { status: 500 })
      }),
    )
    await openLimited()
    const user = userEvent.setup()
    await enterIntake(user)
    expect(
      await screen.findByText('Saved on this device. It will be sent when you are back online.'),
    ).toBeInTheDocument()
    expect(await screen.findByText(/Sign in to send 1 Intake/)).toBeInTheDocument()
    expect(await queue.list()).toHaveLength(1)
    expect(calls).toHaveLength(0)
  })

  it('saves while limited and online with "Sign in again to send it" and sends nothing (reason: auth)', async () => {
    const calls: string[] = []
    server.use(
      http.post('*/api/v1/intakes', () => {
        calls.push('intakes')
        return HttpResponse.json({}, { status: 500 })
      }),
    )
    await openLimited()
    await screen.findByText(BANNER)
    setOnline(true) // limited at startup, then the connection returns
    const user = userEvent.setup()
    await enterIntake(user)
    expect(await screen.findByText('Saved on this device. Sign in again to send it.')).toBeInTheDocument()
    expect(await queue.list()).toHaveLength(1)
    expect(calls).toHaveLength(0)
  })

  it('does not flush the queue when coming online while limited', async () => {
    await queue.enqueue(makeRecord())
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    await openLimited()
    await screen.findByText(BANNER)
    setOnline(true)
    await screen.findByRole('button', { name: 'Sign in to send' })
    expect(fetchSpy).not.toHaveBeenCalled()
    expect((await queue.list())[0].status).toBe('pending')
  })
})
