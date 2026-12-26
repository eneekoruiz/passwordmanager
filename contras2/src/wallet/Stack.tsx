import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import type { Platform } from '../../../src/types'
import { copyToClipboard } from '../../../src/utils/clipboard'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { passwordOf, type WalletAccount } from '../../../src/core/account'
import type { Review } from '../../../src/core/review'
import { CARD_RATIO, PILE_HEIGHT, cardTop, contentHeight, peekFor, pileIndices, pileTop, visibleRange } from '../core/stack'
import type { Renewable } from '../../../src/core/versions'
import { CloseIcon, EditIcon } from '../ui/icons'
import { AccountDetails } from './AccountDetails'
import { wakeMotion } from '../hooks/motion'
import { canTurn, entryLabel, entryName, isSecret, useGlow, type Entry } from './entry'
import { LocalDetails } from './LocalDetails'
import { OpenableCard } from './OpenableCard'

const MOVE = { type: 'spring', stiffness: 280, damping: 31 } as const
const OPEN_TOP = 64
const REVEAL_SECONDS = 30
/** A partir de este ancho, la pila a un lado y la tarjeta abierta al otro. */
const WIDE = 860
const WIDE_CARD = 372
/** Lo que ocupa la pila en una pantalla ancha. */
const LIST = 456

export interface StackActions {
  onEdit: (entry: Entry) => void
  onShare: (account: WalletAccount) => void
  /** Escanear la que renueva a esta, o una antigua para su historial. */
  onScan: (item: Renewable, as: 'renew' | 'past') => void
}

interface StackProps extends StackActions {
  entries: Entry[]
  header: ReactNode
  /** Lo que se ve si no hay ninguna. */
  empty: ReactNode
  review: Review
  folderNameOf: (entry: Entry) => string | null
  /** Una que hay que abrir ya: la que se acaba de guardar, por ejemplo. */
  request: string | null
  onRequestDone: () => void
  onOpenChange: (isOpen: boolean) => void
  /** Con otra ventana delante, no se atiende al teclado. */
  isCovered: boolean
}

interface OpenCard {
  id: string
  /** Desplazamiento y orden en el momento de abrir: mientras está abierta nada se recoloca. */
  scrollTop: number
  order: string[]
}

export function Stack({ entries, header, empty, review, folderNameOf, request, onRequestDone, onOpenChange, isCovered, onEdit, onShare, onScan }: StackProps) {
  const { authorizeSensitiveAction, trackItemAccess, updatePlatform } = useVault()
  const { showToast } = useToast()
  const [open, setOpen] = useState<OpenCard | null>(null)
  const [isRevealed, setIsRevealed] = useState(false)

  // ---- Medidas --------------------------------------------------------------------------
  const scrollerRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0, header: 0 })

  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    const head = headerRef.current
    if (!scroller || !head) return
    const measure = () => setBox({ width: scroller.parentElement!.clientWidth, height: scroller.clientHeight, header: head.offsetHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(scroller)
    observer.observe(head)
    return () => observer.disconnect()
  }, [])

  const isWide = box.width >= WIDE
  const cards = useMemo(() => {
    if (!open || isWide) return entries
    const byId = new Map(entries.map((entry) => [entry.id, entry]))
    return open.order.map((id) => byId.get(id)).filter((entry): entry is Entry => Boolean(entry))
  }, [entries, open, isWide])
  const openIndex = open ? cards.findIndex((card) => card.id === open.id) : -1
  const opened = openIndex >= 0 ? cards[openIndex] : null
  const glow = useGlow(opened)

  // En apaisado la tarjeta encoge para que quepan los datos debajo.
  const cardWidth = isWide ? WIDE_CARD : Math.round(Math.max(220, Math.min(box.width - 32, 420, box.height * 0.44 * CARD_RATIO)))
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
    if (openIndex >= 0 && !isWide) {
      indices.add(openIndex)
      pileIndices(openIndex, cards.length).forEach((index) => indices.add(index))
    }
    return Array.from(indices).sort((a, b) => a - b)
  }, [range, cards.length, openIndex, isWide])

  // Al entrar se reparten desde abajo; las que aparecen luego al desplazarse ya están en su sitio.
  const isDealing = useRef(true)
  const isMeasured = box.width > 0
  useEffect(() => {
    if (!isMeasured) return
    const timer = window.setTimeout(() => {
      isDealing.current = false
    }, 700)
    return () => window.clearTimeout(timer)
  }, [isMeasured])

  // ---- Abrir y cerrar ----------------------------------------------------------------------
  const close = useCallback(() => {
    setIsRevealed(false)
    setOpen(null)
  }, [])

  const openEntry = useCallback(
    (id: string) => {
      setIsRevealed(false)
      setOpen({ id, scrollTop: scrollerRef.current?.scrollTop ?? 0, order: entries.map((entry) => entry.id) })
      navigator.vibrate?.(8)
      wakeMotion()
      if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
    },
    [entries],
  )

  // Se ha borrado (aquí o desde otro dispositivo).
  useEffect(() => {
    if (open && !opened) close()
  }, [open, opened, close])

  const isOpen = Boolean(opened)
  useEffect(() => {
    onOpenChange(isOpen && !isWide)
    return () => onOpenChange(false)
  }, [isOpen, isWide, onOpenChange])

  useEffect(() => {
    if (!request || !isMeasured) return
    const index = entries.findIndex((entry) => entry.id === request)
    if (index === -1) return
    scrollerRef.current?.scrollTo({ top: Math.max(0, cardTop(index, peek, box.header) - box.height * 0.4) })
    openEntry(request)
    onRequestDone()
  }, [request, entries, isMeasured, peek, box, openEntry, onRequestDone])

  useEffect(() => {
    if (isCovered || !isOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isCovered, isOpen, close])

  // ---- Ver, copiar y cambiar --------------------------------------------------------------
  const track = (entry: Entry) => void trackItemAccess(entry.id, entry.account?.identityId)

  /** El dorso de un DNI se puede ver sin más; un secreto, no. */
  const isGuarded = (entry: Entry) => isSecret(entry) || Boolean(entry.item?.customFields?.some((field) => field.protected))

  const toggleReveal = async (entry: Entry) => {
    if (isRevealed) return setIsRevealed(false)
    if (isGuarded(entry) && !(await authorizeSensitiveAction('Ver datos').catch(() => false))) return
    navigator.vibrate?.(12)
    setIsRevealed(true)
    track(entry)
  }

  // Como en la app del banco: los datos se tapan solos, y también al salir de la app.
  const hides = isRevealed && opened !== null && isGuarded(opened)
  useEffect(() => {
    if (!hides) return
    const timer = window.setTimeout(() => setIsRevealed(false), REVEAL_SECONDS * 1000)
    const hide = () => {
      if (document.hidden) setIsRevealed(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [hides])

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
      const ok = await copy(label, value)
      if (ok) showToast(`${label} en el portapapeles. Se borra en 1 minuto.`, 'success')
      return ok
    },
    [copy, showToast],
  )
  const copySecret = async (entry: Entry, label: string, value: string) => {
    if (!(await authorizeSensitiveAction(`Copiar ${label.toLowerCase()}`).catch(() => false))) return false
    const ok = await copyWithToast(label, value)
    if (ok) track(entry)
    return ok
  }

  const change = async (account: WalletAccount, changes: Partial<Platform>, message: string) => {
    try {
      await updatePlatform(account.identityId, account.id, { ...account.platform, ...changes })
      showToast(message, 'success')
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo guardar.'), 'error')
    }
  }

  const bar = (entry: Entry) => (
    <div className="c2-open-bar">
      <button type="button" className="c2-round" onClick={close} aria-label={`Cerrar ${entryName(entry)}`}>
        <CloseIcon />
      </button>
      <button type="button" className="c2-pill" onClick={() => onEdit(entry)}>
        <EditIcon />
        Editar
      </button>
    </div>
  )

  const details = (entry: Entry) =>
    entry.account ? (
      <AccountDetails
        account={entry.account}
        review={review}
        isRevealed={isRevealed}
        seconds={REVEAL_SECONDS}
        onToggle={() => void toggleReveal(entry)}
        onCopy={copy}
        onCopyPassword={() => copySecret(entry, 'Contraseña', passwordOf(entry.account.platform))}
        onEdit={() => onEdit(entry)}
        onShare={() => onShare(entry.account)}
        onChange={(changes, message) => void change(entry.account, changes, message)}
      />
    ) : (
      <LocalDetails
        item={entry.item}
        folderName={folderNameOf(entry)}
        isRevealed={isRevealed}
        seconds={REVEAL_SECONDS}
        onToggle={() => void toggleReveal(entry)}
        onCopy={copy}
        onCopySecret={(label, value) => void copySecret(entry, label, value)}
        onEdit={() => onEdit(entry)}
        onScan={(as) => onScan(entry.item as Renewable, as)}
      />
    )

  const card = (entry: Entry, isFront: boolean) => (
    <OpenableCard
      entry={entry}
      isOpen={isFront}
      isRevealed={isFront && isRevealed && canTurn(entry)}
      onPress={() => {
        if (!isFront) openEntry(entry.id)
        else if (canTurn(entry)) void toggleReveal(entry)
      }}
      onDismiss={close}
      onCopy={(label, value) => void copyWithToast(label, value)}
    />
  )

  const hasPile = opened !== null && !isWide && cards.length > 1
  const inPlace = opened !== null && !isWide

  return (
    <div className={`c2-stack${isWide ? ' is-wide' : ''}`} style={glow ? ({ '--glow': glow } as CSSProperties) : undefined}>
      <span className={`c2-ambient${opened ? ' is-on' : ''}`} aria-hidden="true" />
      <div ref={scrollerRef} className={`c2-scroller${inPlace ? ' is-locked' : ''}`} onScroll={inPlace ? undefined : updateRange}>
        <div className="c2-column" style={{ width: cardWidth, height: contentHeight(layout, peek) }}>
          <div ref={headerRef} className={`c2-header${inPlace ? ' is-away' : ''}`} inert={inPlace}>
            {header}
          </div>
          {isMeasured &&
            painted.map((index) => {
              const entry = cards[index]
              const isFront = inPlace && index === openIndex
              const y = !inPlace
                ? cardTop(index, peek, box.header)
                : isFront
                  ? open!.scrollTop + OPEN_TOP
                  : pileTop(index, openIndex, layout, open!.scrollTop)
              const order = index - range[0]
              return (
                <motion.div
                  key={entry.id}
                  className={`c2-slot${isFront ? ' is-open' : ''}${isWide && index === openIndex ? ' is-picked' : ''}`}
                  style={{ height: cardHeight, zIndex: index + 1 }}
                  initial={isDealing.current ? { y: box.height + order * 46, x: 0 } : false}
                  animate={{ y, x: isWide && index === openIndex ? 20 : 0 }}
                  transition={isDealing.current ? { ...MOVE, delay: Math.min(0.4, order * 0.026) } : MOVE}
                  aria-hidden={inPlace && !isFront ? true : undefined}
                  inert={inPlace && !isFront}
                >
                  <div className="c2-object">{card(entry, isFront)}</div>
                </motion.div>
              )
            })}
        </div>
        {cards.length === 0 && isMeasured && (
          <div className="c2-empty" style={{ top: box.header, width: cardWidth }}>
            {empty}
          </div>
        )}
      </div>

      {isWide && (
        <div className="c2-side-pane">
          <AnimatePresence mode="popLayout" initial={false}>
            {opened ? (
              <motion.div
                key={opened.id}
                className="c2-show"
                style={{ width: Math.min(460, box.width - LIST - 80) + 28 }}
                initial={{ x: -140, opacity: 0, rotate: -2 }}
                animate={{ x: 0, opacity: 1, rotate: 0 }}
                exit={{ opacity: 0, y: 40, transition: { duration: 0.14 } }}
                transition={MOVE}
              >
                {bar(opened)}
                <div className="c2-show-card">
                  <div className="c2-object">{card(opened, true)}</div>
                </div>
                <div className="c2-details">{details(opened)}</div>
              </motion.div>
            ) : (
              <motion.p key="idle" className="c2-idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {cards.length > 0 && 'Elige una tarjeta para verla aquí.'}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      )}

      <AnimatePresence>
        {inPlace && opened && (
          <motion.div
            key={opened.id}
            className="c2-show"
            style={{ width: cardWidth }}
            role="dialog"
            aria-label={entryLabel(opened)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2 }}
          >
            {bar(opened)}
            <motion.div
              className="c2-details"
              style={{ top: OPEN_TOP + cardHeight, bottom: hasPile ? PILE_HEIGHT : 0 }}
              initial={{ y: 44 }}
              animate={{ y: 0 }}
              transition={{ ...MOVE, delay: 0.05 }}
            >
              {details(opened)}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {hasPile && <button type="button" className="c2-pile" style={{ height: PILE_HEIGHT }} onClick={close} aria-label="Volver a todas" />}
    </div>
  )
}
