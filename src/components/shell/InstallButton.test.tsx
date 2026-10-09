import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import InstallButton from './InstallButton'

function offer(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: () => Promise<void>
    userChoice: Promise<{ outcome: string }>
  }
  event.prompt = vi.fn().mockResolvedValue(undefined)
  event.userChoice = Promise.resolve({ outcome })
  act(() => {
    window.dispatchEvent(event)
  })
  return event
}

describe('InstallButton (PWA install)', () => {
  it('shows nothing until the browser offers an install', () => {
    render(<InstallButton />)
    expect(screen.queryByRole('button', { name: /Install LactoLedger/ })).not.toBeInTheDocument()
  })

  it('never prompts by itself; prompts once when tapped', async () => {
    render(<InstallButton />)
    const event = offer()
    expect(event.defaultPrevented).toBe(true)
    expect(event.prompt).not.toHaveBeenCalled()
    expect(screen.getByText(/keeps saved Intakes safer/)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Install LactoLedger on this device' }))
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /Install LactoLedger/ })).not.toBeInTheDocument()
  })

  it('can be dismissed, in memory only', async () => {
    const { unmount } = render(<InstallButton />)
    offer()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('button', { name: /Install LactoLedger/ })).not.toBeInTheDocument()
    unmount()
    render(<InstallButton />) // a fresh mount (next visit) offers it again
    offer()
    expect(screen.getByRole('button', { name: /Install LactoLedger/ })).toBeInTheDocument()
  })

  it('hides after the appinstalled event', () => {
    render(<InstallButton />)
    offer()
    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })
    expect(screen.queryByRole('button', { name: /Install LactoLedger/ })).not.toBeInTheDocument()
  })
})
