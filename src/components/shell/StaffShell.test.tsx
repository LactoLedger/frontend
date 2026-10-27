import { act, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { server } from '../../mocks/server'
import { renderApp, seedSession } from '../../test/renderApp'

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

afterEach(() => setOnline(true))

describe('StaffShell (SRS §4.1)', () => {
  it('shows the Collection Center name and region', async () => {
    await seedSession()
    renderApp('/intake/new')
    expect(await screen.findByText('Demo Collection Center · Central')).toBeInTheDocument()
  })

  it('shows "Collection Center unavailable" when no center is cached', async () => {
    server.use(http.get('*/api/v1/collection-centers', () => HttpResponse.error()))
    await seedSession('COLLECTION_CENTER_STAFF', 60_000, false)
    renderApp('/intake/new')
    expect(await screen.findByText('Collection Center unavailable')).toBeInTheDocument()
  })

  it('renders nav items as links with aria-current on the active one', async () => {
    await seedSession()
    renderApp('/farmers')
    const mainNav = within(await screen.findByRole('navigation', { name: 'Main' }))
    const farmers = mainNav.getByRole('link', { name: 'Farmers' })
    expect(farmers).toHaveAttribute('aria-current', 'page')
    for (const name of ['Milk Intake', 'Collection Centers', 'Disbursements', 'Inquiries']) {
      const link = mainNav.getByRole('link', { name })
      expect(link).toHaveAttribute('href')
      expect(link).not.toHaveAttribute('aria-current')
    }
  })

  it('reacts to the offline event', async () => {
    await seedSession()
    renderApp('/intake/new')
    expect(await screen.findByText('Online')).toBeInTheDocument()
    setOnline(false)
    expect(screen.getByText('Offline')).toBeInTheDocument()
  })
})
