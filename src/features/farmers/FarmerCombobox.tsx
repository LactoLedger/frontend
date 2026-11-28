import { useId, useMemo, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import type { CachedFarmer } from './farmerCache'
import { searchFarmers } from './searchFarmers'
import type { SelectedFarmer } from './selectedFarmer'
import type { FarmerLookupStatus } from './useFarmerLookup'

interface FarmerComboboxProps {
  farmers: CachedFarmer[]
  status: FarmerLookupStatus
  lastRefreshedAt: number | null
  onRefresh: () => void
  value: SelectedFarmer | null
  onSelect: (farmer: SelectedFarmer) => void
  onClear: () => void
  error: string | null
  onBlur: () => void
  inputRef: RefObject<HTMLInputElement | null>
  /** Overrides the default label text. */
  label?: string
}

const NOT_LOADED_TEXT = 'Farmer list not loaded. Connect once to download it.'
const DOWNLOAD_FAILED_TEXT = 'Could not download the Farmer list. Tap Refresh to try again.'

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// Never loaded: a failed download must not look like "connect once" while Online. No raw server text.
function neverLoadedText(status: FarmerLookupStatus): string {
  return status === 'error' ? DOWNLOAD_FAILED_TEXT : NOT_LOADED_TEXT
}

function loadedText(status: FarmerLookupStatus, lastRefreshedAt: number): string {
  const time = formatTime(lastRefreshedAt)
  return status === 'error'
    ? `Could not update the Farmer list. Last updated ${time}`
    : `Farmer list updated ${time}`
}

function statusText(status: FarmerLookupStatus, lastRefreshedAt: number | null): string {
  if (status === 'loading') return 'Loading Farmer list…'
  if (status === 'refreshing') return 'Updating…'
  return lastRefreshedAt === null ? neverLoadedText(status) : loadedText(status, lastRefreshedAt)
}

// ARIA 1.2 combobox with a listbox popup. Never shows the raw Farmer ID.
export default function FarmerCombobox({
  farmers,
  status,
  lastRefreshedAt,
  onRefresh,
  value,
  onSelect,
  onClear,
  error,
  onBlur,
  inputRef,
  label = 'Farmer (type the last digits of the mobile number)',
}: FarmerComboboxProps) {
  const baseId = useId()
  const listId = `${baseId}-list`
  const errorId = `${baseId}-error`
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  const results = useMemo(() => searchFarmers(farmers, query), [farmers, query])
  const expanded = open && !value && query.trim() !== ''
  const optionId = (index: number) => `${baseId}-option-${index}`

  function choose(farmer: CachedFarmer) {
    if (!farmer.registrationComplete) return
    onSelect({ farmerId: farmer.farmerId, mobileNumber: farmer.mobileNumber })
    setQuery('')
    setOpen(false)
    setActiveIndex(-1)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (value) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (results.length === 0) return
      event.preventDefault()
      setOpen(true)
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((current) => (current + step + results.length) % results.length)
    } else if (event.key === 'Enter' && expanded) {
      event.preventDefault() // never submit the form from the search box
      if (activeIndex >= 0) choose(results[activeIndex])
      else if (results.length === 1) choose(results[0])
    } else if (event.key === 'Escape' && expanded) {
      event.preventDefault()
      setOpen(false)
    }
  }

  const inputId = `${baseId}-input`
  const refreshing = status === 'refreshing' || status === 'loading'

  return (
    <div>
      <label htmlFor={inputId} className="mb-1 block font-medium">
        {label}
      </label>
      <div className="flex flex-col gap-2 min-[26rem]:flex-row">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          className="field-input min-w-0 flex-1"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          inputMode="numeric"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={value !== null}
          value={value ? value.mobileNumber : query}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            setActiveIndex(-1)
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            setOpen(false)
            onBlur()
          }}
        />
        {value && (
          <button
            type="button"
            className="btn btn-secondary w-full shrink-0 min-[26rem]:w-auto"
            onClick={() => {
              onClear()
              inputRef.current?.focus()
            }}
          >
            Change
          </button>
        )}
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-label="Matching Farmers"
        hidden={!expanded}
        className="mt-1 max-h-60 overflow-auto rounded-md border border-border bg-white"
      >
        {results.map((farmer, index) => (
          <li
            key={farmer.farmerId}
            id={optionId(index)}
            role="option"
            aria-selected={index === activeIndex}
            aria-disabled={!farmer.registrationComplete || undefined}
            className={`flex min-h-[44px] items-center justify-between gap-2 px-3 ${
              farmer.registrationComplete ? 'cursor-pointer' : 'cursor-not-allowed text-secondary/60'
            } ${index === activeIndex ? 'bg-primary-tint' : ''}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(farmer)}
          >
            <span>{farmer.mobileNumber}</span>
            {!farmer.registrationComplete && <span className="text-sm">Consent not recorded</span>}
          </li>
        ))}
      </ul>
      {expanded && results.length === 0 && (
        <p className="text-sm text-secondary">No Farmer found. Check the digits or refresh the list.</p>
      )}
      <p id={errorId} role="alert" className="field-error mt-1 empty:mt-0">
        {error}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-secondary">
        <span role="status">{statusText(status, lastRefreshedAt)}</span>
        <button type="button" className="btn btn-secondary" onClick={onRefresh} disabled={refreshing}>
          Refresh
        </button>
      </div>
    </div>
  )
}
