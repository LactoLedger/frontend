import { useCallback, useEffect, useState } from 'react'

// Not in the standard DOM lib (Chromium only). Declared locally.
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>
}

// Captures the browser's install offer. Never prompts by itself: install() runs only from a tap.
export function useInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [installed, setInstalled] = useState(false)

  useEffect(() => {
    const onOffer = (event: Event) => {
      event.preventDefault() // keep the offer for our own button
      setDeferred(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    window.addEventListener('beforeinstallprompt', onOffer)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onOffer)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const install = useCallback(async () => {
    if (!deferred) return
    try {
      await deferred.prompt()
      const choice = await deferred.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
    } catch {
      // The offer can only be used once; a failure just hides the button.
    }
    setDeferred(null)
  }, [deferred])

  return { canInstall: deferred !== null && !installed, install, installed }
}
