import { render, screen } from '@testing-library/react'
import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import FarmerCombobox from './FarmerCombobox'
import type { FarmerLookupStatus } from './useFarmerLookup'

function renderCombobox(status: FarmerLookupStatus, lastRefreshedAt: number | null) {
  render(
    <FarmerCombobox
      farmers={[]}
      status={status}
      lastRefreshedAt={lastRefreshedAt}
      onRefresh={() => undefined}
      value={null}
      onSelect={() => undefined}
      onClear={() => undefined}
      error={null}
      onBlur={() => undefined}
      inputRef={createRef<HTMLInputElement>()}
    />,
  )
}

const statusLine = () => screen.getByRole('status')

describe('FarmerCombobox status text', () => {
  it('says the download failed when the list never loaded and the refresh failed', () => {
    renderCombobox('error', null)
    expect(statusLine()).toHaveTextContent('Could not download the Farmer list. Tap Refresh to try again.')
    expect(statusLine()).not.toHaveTextContent('Connect once')
  })

  it('keeps the connect-once text when the list never loaded and the device is offline', () => {
    renderCombobox('empty-offline', null)
    expect(statusLine()).toHaveTextContent('Farmer list not loaded. Connect once to download it.')
  })

  it('keeps the connect-once text for a never-loaded list that is not in error', () => {
    renderCombobox('ready', null)
    expect(statusLine()).toHaveTextContent('Farmer list not loaded. Connect once to download it.')
  })

  it('keeps the last-updated text when an earlier list exists and the refresh failed', () => {
    renderCombobox('error', Date.now())
    expect(statusLine()).toHaveTextContent(/Could not update the Farmer list\. Last updated/)
  })

  it('shows loading and updating text first', () => {
    renderCombobox('loading', null)
    expect(statusLine()).toHaveTextContent('Loading Farmer list…')
  })
})
