import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getPayouts, getQuality, getVolume } from '../../api/aggregatorApi'
import { describeApiError, isApiError } from '../../api/errors'
import type { ReportParts } from './joinCenters'
import type { PeriodRange } from './periodPresets'

export interface ReportParams {
  period: PeriodRange
  page: number
  limit: number
}

interface Loaded {
  key: string
  report: ReportParts | null
  error: string | null
}

// The same from/to/page/limit go to all three endpoints, in parallel, under one AbortController.
async function fetchReport({ period, page, limit }: ReportParams, signal: AbortSignal): Promise<ReportParts> {
  const args = { ...period, page, limit, signal }
  const [volume, quality, payouts] = await Promise.all([getVolume(args), getQuality(args), getPayouts(args)])
  return {
    volume: volume.data,
    quality: quality.data,
    payouts: payouts.data,
    metas: [volume.meta, quality.meta, payouts.meta],
  }
}

// Modeled on usePagedResource (not modified): aborts on param change or unmount, ignores stale
// responses, keeps the last report on a later error, sends an initial-load 403 to /403 (UX only).
// A 401 is handled by the API layer (the aggregator session is cleared and the guard redirects).
export function useAggregateReport(params: ReportParams) {
  const navigate = useNavigate()
  const [reloadToken, setReloadToken] = useState(0)
  const [result, setResult] = useState<Loaded | null>(null)
  const hasLoaded = useRef(false)
  const latest = useRef(params)

  const key = `${JSON.stringify(params)}#${reloadToken}`

  useEffect(() => {
    latest.current = params
  })

  useEffect(() => {
    const controller = new AbortController()
    fetchReport(latest.current, controller.signal)
      .then((report) => {
        if (controller.signal.aborted) return
        hasLoaded.current = true
        setResult({ key, report, error: null })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return // stale or unmounted
        if (isApiError(error) && error.status === 403 && !hasLoaded.current) {
          void navigate('/403', { replace: true })
          return
        }
        setResult((previous) => ({ key, report: previous?.report ?? null, error: describeApiError(error) }))
      })
    return () => controller.abort()
  }, [key, navigate])

  const reload = useCallback(() => setReloadToken((token) => token + 1), [])

  return {
    report: result?.report ?? null,
    loading: result === null || result.key !== key,
    error: result && result.key === key ? result.error : null,
    reload,
  }
}
