import { useContext } from 'react'
import { AggregatorAuthContext } from './aggregatorAuthContext'
import type { AggregatorAuthContextValue } from './aggregatorAuthContext'

export function useAggregatorAuth(): AggregatorAuthContextValue {
  const value = useContext(AggregatorAuthContext)
  if (!value) throw new Error('useAggregatorAuth must be used inside AggregatorAuthProvider')
  return value
}
