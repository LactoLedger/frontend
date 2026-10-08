import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { runSessionEndCleanups } from '../../auth/sessionCleanup'
import { MOCK_FARMERS } from '../../mocks/handlers'
import { server } from '../../mocks/server'
import { renderApp, seedSession } from '../../test/renderApp'
import { farmerCache } from '../farmers/farmerCache'
import '../farmers/registerSessionCleanup'
import { refreshFarmerCache } from '../farmers/refreshFarmerCache'
import { peekDraft } from './intakeDraft'

const GOOD = MOCK_FARMERS[1].mobileNumber

async function openForm() {
  await seedSession()
  const view = renderApp('/intake/new')
  await screen.findByText(/Farmer list updated/)
  return { view, user: userEvent.setup() }
}

describe('draft (memory only) (REQ-NF-USAB-4.3)', () => {
  it('stores nothing after a clean unmount', async () => {
    const { view } = await openForm()
    view.unmount()
    expect(peekDraft()).toBeNull()
  })

  it('stores typed values on unmount and clears them once the form is mounted again', async () => {
    const { view, user } = await openForm()
    await user.type(screen.getByLabelText('Milk volume (liters)'), '20')
    view.unmount()
    expect(peekDraft()).toMatchObject({ volume: '20' })

    renderApp('/intake/new')
    await waitFor(() => expect(screen.getByLabelText('Milk volume (liters)')).toHaveValue('20'))
    await waitFor(() => expect(peekDraft()).toBeNull())
  })

  it('explicit logout does not keep typed values for the next person', async () => {
    const { user } = await openForm()
    await user.type(screen.getByLabelText('Milk volume (liters)'), '20')
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await screen.findByRole('heading', { name: 'Staff/Admin Login' })
    expect(peekDraft()).toBeNull()

    await user.type(screen.getByLabelText('Username'), 'demo-admin')
    await user.type(screen.getByLabelText('Password'), 'demo-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByRole('heading', { name: 'New Milk Intake Record' })
    expect(screen.getByLabelText('Milk volume (liters)')).toHaveValue('')
  })

  it('"Record another" leaves no draft behind', async () => {
    const { user, view } = await openForm()
    await user.type(screen.getByRole('combobox'), GOOD.slice(-4))
    await user.click(await screen.findByRole('option', { name: new RegExp(GOOD) }))
    await user.keyboard('20{Enter}28{Enter}4.5')
    await user.click(screen.getByRole('button', { name: 'Save Intake' }))
    await screen.findByRole('heading', { name: 'Intake saved' })
    await user.click(screen.getByRole('button', { name: 'Record another Intake' }))
    view.unmount()
    expect(peekDraft()).toBeNull()
  })

  it('a saved Intake leaves no draft even if the form unmounts afterwards', async () => {
    server.use(http.post('*/api/v1/intakes', () => HttpResponse.error()))
    const { user, view } = await openForm()
    await user.type(screen.getByRole('combobox'), GOOD.slice(-4))
    await user.click(await screen.findByRole('option', { name: new RegExp(GOOD) }))
    await user.keyboard('20{Enter}28{Enter}4.5')
    await user.click(screen.getByRole('button', { name: 'Save Intake' }))
    await screen.findByRole('heading', { name: 'Saved on this device' })
    view.unmount()
    expect(peekDraft()).toBeNull()
  })
})

describe('Farmer refresh epoch (Stage 3 hardening)', () => {
  it('a refresh in flight during logout does not repopulate the cache', async () => {
    await seedSession()
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    server.use(
      http.get('*/api/v1/farmers', async () => {
        await gate
        return HttpResponse.json({
          success: true,
          data: MOCK_FARMERS.slice(0, 2),
          error: null,
          meta: { total: 2, page: 1, limit: 100, totalPages: 1 },
        })
      }),
    )
    const pending = refreshFarmerCache('mock-center-1')
    const settled = pending.catch((error: unknown) => error)
    await runSessionEndCleanups() // logout happens while the request is in flight
    release()
    const outcome = await settled
    expect(outcome).toBeInstanceOf(DOMException)
    expect(await farmerCache.getAll()).toEqual([])
    expect(await farmerCache.getMeta()).toBeNull()
  })
})
