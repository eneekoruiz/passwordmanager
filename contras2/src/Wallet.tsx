import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useVault } from '../../src/context/VaultContext'
import { useToast } from '../../src/components/ui/ToastProvider'
import type { Identity, SortMode } from '../../src/types'
import { copyToClipboard } from '../../src/utils/clipboard'
import { openExternalUrl, getPlatformUrl } from '../../src/utils/platformUtils'
import { passwordOf, searchAccounts, sortAccounts, toWalletAccounts, type WalletAccount } from './account'
import { CardDetails } from './CardDetails'
import { CheckIcon, MoreIcon, PlusIcon, SearchIcon } from './icons'
import { PassCard } from './PassCard'
import { CARD_RATIO, PILE_HEIGHT, cardTop, contentHeight, peekFor, pileIndices, pileTop, visibleRange } from './stack'

const MOVE = { type: 'spring', stiffness: 300, damping: 33 } as const
const OPEN_TOP = 58
const REVEAL_SECONDS = 30
const SORT_KEY = 'contras.sortMode'
const SORTS: { mode: SortMode; label: string }[] = [
  { mode: 'alpha-asc', label: 'Por nombre' },
  { mode: 'usage-desc', label: 'Más usadas' },
  { mode: 'access-desc', label: 'Usadas hace poco' },
  { mode: 'created-desc', label: 'Añadidas hace poco' },
]

export interface WalletAction {
  label: string
  onSelect: () => void
  danger?: boolean
}

interface WalletProps {
  identities: Identity[]
  status: string
  actions: WalletAction[]
  /** Con un formulario o los ajustes delante, la cartera no atiende al teclado. */
  isCovered: boolean
  onCreate: () => void
  onEdit: (account: WalletAccount) => void
}

interface OpenCard {
  id: string
  /** Desplazamiento y orden en el momento de abrir: mientras está abierta nada se recoloca. */
  scrollTop: number
  order: string[]
}

export function Wallet({ identities, status, actions, isCovered, onCreate, onEdit }: WalletProps) {
  const { authorizeSensitiveAction, trackItemAccess } = useVault()
  const { showToast } = useToast()

  const [query, setQuery] = useState('')
  const [identityId, setIdentityId] = useState<string | null>(null)
  const [sortMode, setSortMode] = useState<SortMode>(() => {
    const stored = window.localStorage.getItem(SORT_KEY)
    return SORTS.find((sort) => sort.mode === stored)?.mode ?? 'alpha-asc'
  })
  const [open, setOpen] = useState<OpenCard | null>(null)
  const [isRevealed, setIsRevealed] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(REVEAL_SECONDS)

  // ---- Qué tarjetas hay -----------------------------------------------------------------
  const all = useMemo(() => toWalletAccounts(identities), [identities])
  const owners = useMemo(() => identities.filter((identity) => identity.platforms.length > 0), [identities])
  const activeOwner = owners.length > 1 && owners.some((owner) => owner.id === identityId) ? identityId : null

  const cards = useMemo(() => {
    if (open) {
      const byId = new Map(all.map((account) => [account.id, account]))
      return open.order.map((id) => byId.get(id)).filter((account): account is WalletAccount => Boolean(account))
    }
    const owned = activeOwner ? all.filter((account) => account.identityId === activeOwner) : all
    return sortAccounts(searchAccounts(owned, query), sortMode)
  }, [all, open, activeOwner, query, sortMode])

  const openIndex = open ? cards.findIndex((card) => card.id === open.id) : -1
  const openAccount = openIndex >= 0 ? cards[openIndex] : null

  // ---- Medidas --------------------------------------------------------------------------
  const scrollerRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0, header: 0 })

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    const header = headerRef.current
    if (!scroller || !header) return
    const measure = () => setBox({ width: scroller.clientWidth, height: scroller.clientHeight, header: header.offsetHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    observer.observe(header)
    return () => observer.disconnect()
  }, [])

  // En apaisado la tarjeta encoge para que quepan los datos debajo.
  const cardWidth = Math.round(Math.max(220, Math.min(box.width - 32, 420, box.height * 0.44 * CARD_RATIO)))
  const cardHeight = Math.round(cardWidth / CARD_RATIO)
  const layout = useMemo(
    () => ({ count: cards.length, cardHeight, offset: box.header, viewportHeight: box.height }),
    [cards.length, cardHeight, box.header, box.height],
  )
  const peek = peekFor(layout)

  const [range, setRange] = useState<[number, number]>([0, 0])
  const updateRange = useCallback(() => {
    const next = visibleRange(layout, peek, scrollerRef.current?.scrollTop ?? 0)
    setRange((prev) => (prev[0] === next[0] && prev[1] === next[1] ? prev : next))
  }, [layout, peek])
  useLayoutEffect(updateRange, [updateRange])

  const painted = useMemo(() => {
    const indices = new Set<number>()
    for (let i = range[0]; i < Math.min(range[1], cards.length); i += 1) indices.add(i)
    if (openIndex >= 0) {
      indices.add(openIndex)
      pileIndices(openIndex, cards.length).forEach((index) => indices.add(index))
    }
    return Array.from(indices).sort((a, b) => a - b)
  }, [range, cards.length, openIndex])

  // ---- Abrir, cerrar y ver datos ----------------------------------------------------------
  const close = useCallback(() => {
    setIsRevealed(false)
    setOpen(null)
  }, [])

  // La cuenta abierta se ha borrado (aquí o desde otro dispositivo).
  useEffect(() => {
    if (open && !openAccount) close()
  }, [open, openAccount, close])

  const openCard = (account: WalletAccount) => {
    setOpen({ id: account.id, scrollTop: scrollerRef.current?.scrollTop ?? 0, order: cards.map((card) => card.id) })
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
  }

  const toggleReveal = async () => {
    if (!openAccount) return
    if (isRevealed) {
      setIsRevealed(false)
      return
    }
    if (!(await authorizeSensitiveAction('Ver datos').catch(() => false))) return
    setSecondsLeft(REVEAL_SECONDS)
    setIsRevealed(true)
    void trackItemAccess(openAccount.id, openAccount.identityId)
  }

  // Como en la app del banco: los datos se tapan solos, y también al salir de la app.
  useEffect(() => {
    if (!isRevealed) return
    const deadline = Date.now() + REVEAL_SECONDS * 1000
    const timer = window.setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000)
      if (left <= 0) setIsRevealed(false)
      else setSecondsLeft(left)
    }, 250)
    const hide = () => {
      if (document.hidden) setIsRevealed(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [isRevealed])

  const copy = useCallback(
    async (label: string, value: string) => {
      const ok = await copyToClipboard(value)
      if (!ok) showToast(`No se pudo copiar: ${label.toLowerCase()}. Mantén pulsado el texto para copiarlo.`, 'error')
      return ok
    },
    [showToast],
  )

  const copyWithToast = useCallback(
    async (label: string, value: string) => {
      if (await copy(label, value)) showToast(`${label} en el portapapeles. Se borra en 1 minuto.`, 'success')
    },
    [copy, showToast],
  )

  const copyPassword = async () => {
    if (!openAccount) return
    if (!(await authorizeSensitiveAction('Copiar contraseña').catch(() => false))) return
    await copyWithToast('Contraseña', passwordOf(openAccount.platform))
    void trackItemAccess(openAccount.id, openAccount.identityId)
  }

  // ---- Teclado ----------------------------------------------------------------------------
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (isCovered) return
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLInputElement
      if (event.key === 'Escape') {
        if (open) close()
        else if (query) setQuery('')
        else if (typing) (event.target as HTMLInputElement).blur()
      } else if (event.key === '/' && !typing && !open) {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isCovered, open, close, query])

  const changeSort = (mode: SortMode) => {
    setSortMode(mode)
    window.localStorage.setItem(SORT_KEY, mode)
  }

  const count = `${all.length} ${all.length === 1 ? 'cuenta' : 'cuentas'}`
  const isMeasured = box.width > 0

  return (
    <div className="c2-stage">
      <div ref={scrollerRef} className={`c2-scroller${open ? ' is-locked' : ''}`} onScroll={open ? undefined : updateRange}>
        <div className="c2-column" style={{ width: cardWidth, height: contentHeight(layout, peek) }}>
          <motion.div
            ref={headerRef}
            className="c2-header"
            animate={{ opacity: open ? 0 : 1 }}
            transition={{ duration: 0.18 }}
            inert={Boolean(open)}
          >
            <div className="c2-title-row">
              <div>
                <h1>Contras</h1>
                <p>{status ? `${count}. ${status}` : count}</p>
              </div>
              <button type="button" className="c2-round" onClick={onCreate} aria-label="Añadir cuenta">
                <PlusIcon />
              </button>
              <Menu sortMode={sortMode} onSort={changeSort} actions={actions} />
            </div>

            {all.length > 0 && (
              <label className="c2-search">
                <SearchIcon />
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    scrollerRef.current?.scrollTo({ top: 0 })
                  }}
                  placeholder="Buscar"
                  aria-label="Buscar cuentas"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="search"
                />
              </label>
            )}

            {owners.length > 1 && (
              <div className="c2-owners" role="group" aria-label="Filtrar por correo">
                <button type="button" aria-pressed={!activeOwner} onClick={() => setIdentityId(null)}>
                  Todas
                </button>
                {owners.map((owner) => (
                  <button key={owner.id} type="button" aria-pressed={activeOwner === owner.id} onClick={() => setIdentityId(owner.id)}>
                    {owner.email.includes('@') ? owner.email : 'Sin correo'}
                  </button>
                ))}
              </div>
            )}
          </motion.div>

          {isMeasured &&
            painted.map((index) => {
              const account = cards[index]
              const isOpen = index === openIndex
              const y = !open
                ? cardTop(index, peek, box.header)
                : isOpen
                  ? open.scrollTop + OPEN_TOP
                  : pileTop(index, openIndex, layout, open.scrollTop)
              return (
                <motion.div
                  key={account.id}
                  className={`c2-slot${isOpen ? ' is-open' : ''}`}
                  style={{ height: cardHeight, zIndex: index + 1 }}
                  initial={false}
                  animate={{ y }}
                  transition={MOVE}
                  aria-hidden={open && !isOpen ? true : undefined}
                  inert={Boolean(open) && !isOpen}
                >
                  <Draggable enabled={isOpen} onDismiss={close}>
                    <PassCard
                      account={account}
                      isOpen={isOpen}
                      isRevealed={isOpen && isRevealed}
                      onPress={() => (isOpen ? void toggleReveal() : openCard(account))}
                      onCopy={copyWithToast}
                    />
                  </Draggable>
                </motion.div>
              )
            })}
        </div>

        {all.length === 0 ? (
          <Empty title="Aún no hay tarjetas" text="Añade tu primera cuenta y aparecerá aquí como una tarjeta." action="Añadir cuenta" onAction={onCreate} />
        ) : (
          cards.length === 0 && (
            <Empty
              title="Ninguna tarjeta coincide"
              text={`No hay cuentas con «${query.trim()}»${activeOwner ? ' en este correo' : ''}.`}
              action="Borrar búsqueda"
              onAction={() => {
                setQuery('')
                setIdentityId(null)
              }}
            />
          )
        )}
      </div>

      <AnimatePresence>
        {open && openAccount && (
          <motion.div
            key="bar"
            className="c2-open-bar"
            style={{ width: cardWidth }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <button type="button" onClick={close}>
              Listo
            </button>
            <button type="button" onClick={() => onEdit(openAccount)}>
              Editar
            </button>
          </motion.div>
        )}
        {open && openAccount && (
          <div
            key={`details-${open.id}`}
            className="c2-details-frame"
            style={{ width: cardWidth, top: OPEN_TOP + cardHeight, bottom: cards.length > 1 ? PILE_HEIGHT : 0 }}
          >
            <CardDetails
              account={openAccount}
              isRevealed={isRevealed}
              secondsLeft={secondsLeft}
              onToggle={() => void toggleReveal()}
              onCopyPassword={() => void copyPassword()}
              onOpenWeb={getPlatformUrl(openAccount.name) ? () => openExternalUrl(openAccount.name) : null}
              onCopy={copy}
            />
          </div>
        )}
      </AnimatePresence>

      {open && cards.length > 1 && (
        <button type="button" className="c2-pile" style={{ height: PILE_HEIGHT }} onClick={close} aria-label="Volver a todas las tarjetas" />
      )}
    </div>
  )
}

/** La tarjeta abierta se puede bajar con el dedo para devolverla a la cartera. */
function Draggable({ enabled, onDismiss, children }: { enabled: boolean; onDismiss: () => void; children: React.ReactNode }) {
  const dragged = useRef(false)
  return (
    <motion.div
      className="c2-drag"
      drag={enabled ? 'y' : false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.08, bottom: 0.55 }}
      dragMomentum={false}
      onDragStart={() => {
        dragged.current = true
      }}
      onDragEnd={(_, info) => {
        window.setTimeout(() => {
          dragged.current = false
        }, 0)
        if (info.offset.y > 90 || info.velocity.y > 700) onDismiss()
      }}
      onClickCapture={(event) => {
        // Soltar después de arrastrar no cuenta como toque.
        if (dragged.current) event.stopPropagation()
      }}
    >
      {children}
    </motion.div>
  )
}

function Empty({ title, text, action, onAction }: { title: string; text: string; action: string; onAction: () => void }) {
  return (
    <div className="c2-empty">
      <h2>{title}</h2>
      <p>{text}</p>
      <button type="button" onClick={onAction}>
        {action}
      </button>
    </div>
  )
}

function Menu({ sortMode, onSort, actions }: { sortMode: SortMode; onSort: (mode: SortMode) => void; actions: WalletAction[] }) {
  const [isOpen, setIsOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [isOpen])

  const run = (action: () => void) => () => {
    setIsOpen(false)
    action()
  }

  return (
    <div className="c2-menu" ref={rootRef}>
      <button type="button" className="c2-round" onClick={() => setIsOpen((value) => !value)} aria-label="Más opciones" aria-expanded={isOpen}>
        <MoreIcon />
      </button>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className="c2-menu-panel"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.14 }}
          >
            <div role="group" aria-label="Orden de las tarjetas">
              {SORTS.map((sort) => (
                <button key={sort.mode} type="button" aria-pressed={sortMode === sort.mode} onClick={run(() => onSort(sort.mode))}>
                  {sort.label}
                  {sortMode === sort.mode && <CheckIcon />}
                </button>
              ))}
            </div>
            <div>
              {actions.map((action) => (
                <button key={action.label} type="button" className={action.danger ? 'is-danger' : undefined} onClick={run(action.onSelect)}>
                  {action.label}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
