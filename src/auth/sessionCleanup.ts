// Cleanups that must run when a Staff/Admin session ends (logout, expiry or 401),
// e.g. removing cached Farmer mobile numbers. A failing cleanup never blocks logout.
type Cleanup = () => void | Promise<void>

const cleanups = new Set<Cleanup>()

export function registerSessionEndCleanup(fn: Cleanup): () => void {
  cleanups.add(fn)
  return () => {
    cleanups.delete(fn)
  }
}

export async function runSessionEndCleanups(): Promise<void> {
  await Promise.allSettled([...cleanups].map(async (fn) => fn()))
}
