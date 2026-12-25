import { useEffect, useRef, type ReactNode } from 'react'
import type { SortMode } from '../../../src/types'
import { SearchIcon, SortIcon } from '../ui/icons'
import { breakAfterAt } from './rows'

export const SORTS: { mode: SortMode; label: string }[] = [
  { mode: 'alpha-asc', label: 'De la A a la Z' },
  { mode: 'alpha-desc', label: 'De la Z a la A' },
  { mode: 'usage-desc', label: 'Más usadas' },
  { mode: 'access-desc', label: 'Usadas hace poco' },
  { mode: 'created-desc', label: 'Nuevas primero' },
  { mode: 'created-asc', label: 'Antiguas primero' },
]

export interface SearchState {
  query: string
  onQuery: (query: string) => void
  sortMode: SortMode
  onSort: (mode: SortMode) => void
  /** Con otra ventana delante, «/» no hace nada. */
  isCovered: boolean
}

export function Header({ title, note, lead, aside, children }: { title: string; note?: ReactNode; lead?: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  return (
    <>
      {lead}
      <div className="c2-title">
        <div>
          <h1 className={title.length > 15 ? 'is-long' : undefined}>{breakAfterAt(title)}</h1>
          {note && <p>{note}</p>}
        </div>
        {aside}
      </div>
      {children}
    </>
  )
}

export function Search({ query, onQuery, sortMode, onSort, isCovered, placeholder }: SearchState & { placeholder: string }) {
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isCovered) return
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof Element && event.target.matches('input, textarea, select')
      if (event.key === '/' && !typing) {
        event.preventDefault()
        ref.current?.focus()
      } else if (event.key === 'Escape' && event.target === ref.current) {
        if (query) onQuery('')
        else ref.current?.blur()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isCovered, query, onQuery])

  return (
    <div className="c2-search">
      <label>
        <SearchIcon />
        <input
          ref={ref}
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="search"
        />
      </label>
      <label className="c2-round" title="Ordenar">
        <SortIcon />
        <select value={sortMode} onChange={(event) => onSort(event.target.value as SortMode)} aria-label="Ordenar">
          {SORTS.map((sort) => (
            <option key={sort.mode} value={sort.mode}>
              {sort.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

interface EmptyProps {
  title: string
  text: string
  action?: string
  onAction?: () => void
  /** Otra manera de empezar. */
  other?: { label: string; onSelect: () => void }
}

export function Empty({ title, text, action, onAction, other }: EmptyProps) {
  return (
    <>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="c2-pills">
        {action && (
          <button type="button" className="c2-pill is-strong" onClick={onAction}>
            {action}
          </button>
        )}
        {other && (
          <button type="button" className="c2-pill" onClick={other.onSelect}>
            {other.label}
          </button>
        )}
      </div>
    </>
  )
}
