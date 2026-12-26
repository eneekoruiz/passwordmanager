import { useEffect, useRef, useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import type { DocumentVaultItem, FileAttachment, LocalCategory, LocalVaultItem } from '../../../src/types'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { generateId } from '../../../src/utils/id'
import { createLocalVaultItem, normalizeLocalVaultItem } from '../../../src/utils/vaultItem'
import { DOCUMENT_NAMES, localName, parseDay } from '../../../src/core/local'
import { addPast, renew, type Edition, type Renewable } from '../../../src/core/versions'
import { saveFile } from '../../../src/core/files/store'
import { Chips, SelectField, TextField, Toggle } from '../forms/fields'
import { PictureCanvas } from '../objects/ScanFace'
import { CameraIcon, CloseIcon, PlusIcon, TrashIcon, TurnIcon } from '../ui/icons'
import { CropStep } from './CropStep'
import { Pick } from './Pick'
import type { Quad } from '../../../src/core/scan/detect'
import { cutCard, openPhoto, toJpeg, turnOver } from '../../../src/core/scan/source'

/** Para qué se escanea: tarjetas nuevas, la que renueva a otra, o una antigua para el historial. */
export type ScanPurpose = { as: 'new'; folder: LocalCategory | null } | { as: 'renew' | 'past'; item: Renewable }

type CardKind = 'CUSTOM' | 'DNI' | 'DRIVING_LICENSE' | 'PASSPORT' | 'FINANCE'
const CARD_KINDS: { value: CardKind; label: string }[] = [
  { value: 'CUSTOM', label: 'Carné o tarjeta' },
  { value: 'DNI', label: DOCUMENT_NAMES.DNI },
  { value: 'DRIVING_LICENSE', label: DOCUMENT_NAMES.DRIVING_LICENSE },
  { value: 'PASSPORT', label: DOCUMENT_NAMES.PASSPORT },
  { value: 'FINANCE', label: 'Del banco' },
]

interface Shot {
  id: string
  front: HTMLCanvasElement | null
  back: HTMLCanvasElement | null
  /** Dónde estaba en la foto, para saber cuál es su dorso si se les da la vuelta a todas. */
  place: { x: number; y: number }
  name: string
  kind: CardKind
  from: string
  until: string
  /** Si ya hay un DNI guardado: es el nuevo, uno de antes o el de otra persona. */
  meets: 'renew' | 'past' | 'other'
}

type Step = { at: 'pick' } | { at: 'crop'; photo: HTMLCanvasElement } | { at: 'check' }
/** Qué se está fotografiando: las caras, el dorso de una o los de todas. */
type Aim = { side: 'front' } | { side: 'back'; shot: string | 'all' }

const placeOf = (quad: Quad, photo: HTMLCanvasElement) => ({ x: quad.reduce((sum, { x }) => sum + x, 0) / 4 / photo.width, y: quad.reduce((sum, { y }) => sum + y, 0) / 4 / photo.height })

const newShot = (front: HTMLCanvasElement | null, place = { x: 0.5, y: 0.5 }): Shot => ({ id: generateId(), front, back: null, place, name: '', kind: 'CUSTOM', from: '', until: '', meets: 'renew' })

export default function Scanner({ purpose, onClose, onSaved }: { purpose: ScanPurpose; onClose: () => void; onSaved: (item: LocalVaultItem, isNew: boolean) => void }) {
  const { localItems, saveLocalItem } = useVault()
  const { showToast } = useToast()
  const isNew = purpose.as === 'new'
  const [step, setStep] = useState<Step>({ at: 'pick' })
  const [aim, setAim] = useState<Aim>({ side: 'front' })
  const [shots, setShots] = useState<Shot[]>([])
  const [isLocalOnly, setIsLocalOnly] = useState(isNew ? false : Boolean(purpose.item.isLocalOnly))
  const [isBusy, setIsBusy] = useState(false)
  const ref = useRef<HTMLFormElement>(null)

  const change = (id: string, changes: Partial<Shot>) => setShots((all) => all.map((shot) => (shot.id === id ? { ...shot, ...changes } : shot)))
  const leave = () => {
    if (shots.length > 0 && !window.confirm('¿Salir sin guardar lo que has escaneado?')) return
    onClose()
  }
  const latest = useRef(leave)
  latest.current = leave
  useEffect(() => {
    ref.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') latest.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const take = async (file: File | undefined) => {
    if (!file) return
    setIsBusy(true)
    try {
      setStep({ at: 'crop', photo: await openPhoto(file) })
    } catch {
      showToast('No se pudo abrir esa foto. Prueba con otra.', 'error')
    }
    setIsBusy(false)
  }

  const cut = (photo: HTMLCanvasElement, quads: Quad[]) => {
    const cards = quads.map((quad) => ({ card: cutCard(photo, quad), place: placeOf(quad, photo) }))
    if (aim.side === 'front') setShots((all) => [...all, ...cards.map(({ card, place }) => newShot(card, place))])
    else if (aim.shot !== 'all') change(aim.shot, { back: cards[0].card })
    else {
      // Cada dorso es de la tarjeta que estaba en ese sitio.
      setShots((all) => {
        const free = [...all]
        const backs = new Map<string, HTMLCanvasElement>()
        for (const { card, place } of cards) {
          if (free.length === 0) break
          const away = (shot: Shot) => Math.hypot(shot.place.x - place.x, shot.place.y - place.y)
          const nearest = free.reduce((best, shot) => (away(shot) < away(best) ? shot : best))
          backs.set(nearest.id, card)
          free.splice(free.indexOf(nearest), 1)
        }
        return all.map((shot) => ({ ...shot, back: backs.get(shot.id) ?? shot.back }))
      })
    }
    setStep({ at: 'check' })
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    const nameless = isNew && shots.find((shot) => !shot.name.trim())
    if (nameless) return showToast(shots.length > 1 ? 'Ponles nombre a todas.' : 'Ponle un nombre.', 'error')
    setIsBusy(true)
    try {
      let last: LocalVaultItem | null = null
      let lastIsNew = true
      const known = new Map(localItems.map((item) => [item.id, item]))
      for (const shot of shots) {
        const name = shot.name.trim() || (isNew ? 'Tarjeta' : localName(purpose.item))
        const isBank = isNew ? shot.kind === 'FINANCE' : purpose.item.type === 'FINANCE'
        const files: FileAttachment[] = []
        for (const [role, card] of [['front', shot.front], ['back', shot.back]] as const) {
          if (card) files.push(await saveFile(await toJpeg(card), { name: `${name} (${role === 'front' ? 'por delante' : 'por detrás'})`, role, isScan: true, ...(isBank ? { isMasked: true } : {}) }))
        }
        const edition: Edition = { attachments: files, validFrom: shot.from || null, expiry: shot.until || null }
        const twin = isNew && shot.meets !== 'other' ? twinOf(shot, [...known.values()]) : null
        const owner = isNew ? twin : purpose.item
        const as = isNew ? shot.meets : purpose.as
        let item: LocalVaultItem
        if (owner && as === 'past') item = addPast(owner, edition, shot.until)
        else if (owner) item = renew(owner, edition)
        else {
          const folder = isNew ? purpose.folder : null
          const base = { title: name, attachments: files, validFrom: edition.validFrom, isLocalOnly, ...(folder ? { categoryId: folder.id, categoryLabel: folder.label } : {}) }
          item = isBank
            ? ({ ...createLocalVaultItem('FINANCE'), ...base, expiry: edition.expiry } as LocalVaultItem)
            : ({ ...createLocalVaultItem('DOCUMENT'), ...base, documentTemplate: shot.kind === 'FINANCE' ? 'CUSTOM' : shot.kind, hasExpiry: Boolean(shot.until), expiryDate: shot.until || null } as LocalVaultItem)
        }
        const ready = normalizeLocalVaultItem(item)
        await saveLocalItem(ready)
        known.set(ready.id, ready)
        last = ready
        lastIsNew = !owner
      }
      if (last) onSaved(last, lastIsNew)
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo guardar.'), 'error')
      setIsBusy(false)
    }
  }

  const title = purpose.as === 'renew' ? `Renovar ${localName(purpose.item)}` : purpose.as === 'past' ? 'Uno de antes' : 'Escanear'

  return (
    <motion.form
      ref={ref}
      className="c2-scanner"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      noValidate
      onSubmit={(event) => void save(event)}
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 310, damping: 36 }}
    >
      <header className="c2-form-bar">
        <button type="button" className="c2-round is-small" onClick={leave} aria-label="Cerrar">
          <CloseIcon />
        </button>
        <h2>{title}</h2>
        {step.at === 'check' ? (
          <button type="submit" className="c2-pill is-strong" disabled={isBusy}>
            {isBusy ? 'Guardando…' : shots.length > 1 ? `Guardar ${shots.length}` : 'Guardar'}
          </button>
        ) : (
          <span />
        )}
      </header>

      {step.at === 'pick' && (
        <Pick
          text={
            aim.side === 'back'
              ? aim.shot === 'all'
                ? 'Dales la vuelta a todas sin moverlas de sitio y haz la foto. Cada dorso irá con su tarjeta.'
                : 'Ahora, por detrás.'
              : isNew
                ? 'Ponla sobre algo liso y de otro color. Si pones varias a la vez, separadas, saco una tarjeta de cada una.'
                : purpose.as === 'renew'
                  ? 'Haz una foto del nuevo. El que tienes ahora pasa al historial con su foto y sus fechas.'
                  : 'Haz una foto del antiguo. Va directo al historial; el de ahora no cambia.'
          }
          isBusy={isBusy}
          onTake={(file) => void take(file)}
          skip={
            aim.side === 'back' || shots.length > 0
              ? { label: 'Volver', onSelect: () => setStep({ at: 'check' }) }
              : !isNew
                ? {
                    label: 'Seguir sin foto',
                    onSelect: () => {
                      setShots([newShot(null)])
                      setStep({ at: 'check' })
                    },
                  }
                : null
          }
        />
      )}

      {step.at === 'crop' && <CropStep photo={step.photo} isSingle={!isNew || (aim.side === 'back' && aim.shot !== 'all')} onCut={(quads) => cut(step.photo, quads)} onRetry={() => setStep({ at: 'pick' })} />}

      {step.at === 'check' && (
        <div className="c2-form-scroll">
          <div className="c2-shots">
            {shots.map((shot) => (
              <ShotEditor
                key={shot.id}
                shot={shot}
                purpose={purpose}
                twin={isNew ? twinOf(shot, localItems) : null}
                onChange={(changes) => change(shot.id, changes)}
                onBack={() => {
                  setAim({ side: 'back', shot: shot.id })
                  setStep({ at: 'pick' })
                }}
                onRemove={shots.length > 1 ? () => setShots(shots.filter((other) => other !== shot)) : undefined}
              />
            ))}
            <div className="c2-pills is-centered">
              {shots.length > 1 && shots.some((shot) => !shot.back) && (
                <button
                  type="button"
                  className="c2-pill"
                  onClick={() => {
                    setAim({ side: 'back', shot: 'all' })
                    setStep({ at: 'pick' })
                  }}
                >
                  <TurnIcon />
                  Los dorsos de todas
                </button>
              )}
              {isNew && (
                <button
                  type="button"
                  className="c2-pill"
                  onClick={() => {
                    setAim({ side: 'front' })
                    setStep({ at: 'pick' })
                  }}
                >
                  <PlusIcon />
                  Escanear más
                </button>
              )}
            </div>
            {isNew && <Toggle label="Solo en este dispositivo" note="Si no, se guarda también en tu nube, cifrada. Si pierdes el móvil, lo que esté solo aquí se pierde." isOn={isLocalOnly} onChange={setIsLocalOnly} />}
            <p className="c2-small">La foto se recorta y se cifra aquí, en este dispositivo. Nadie más puede verla. La original sigue en tus fotos: bórrala de ahí si no la quieres suelta.</p>
          </div>
        </div>
      )}
    </motion.form>
  )
}

/** El documento del mismo tipo que ya está guardado. */
function twinOf(shot: Shot, items: LocalVaultItem[]): DocumentVaultItem | null {
  if (shot.kind === 'CUSTOM' || shot.kind === 'FINANCE') return null
  return items.find((item): item is DocumentVaultItem => item.type === 'DOCUMENT' && item.documentTemplate === shot.kind) ?? null
}

interface ShotEditorProps {
  shot: Shot
  purpose: ScanPurpose
  twin: DocumentVaultItem | null
  onChange: (changes: Partial<Shot>) => void
  onBack: () => void
  onRemove?: () => void
}

function ShotEditor({ shot, purpose, twin, onChange, onBack, onRemove }: ShotEditorProps) {
  const isNew = purpose.as === 'new'
  const isBank = isNew ? shot.kind === 'FINANCE' : purpose.item.type === 'FINANCE'
  const isPast = isNew ? Boolean(twin) && shot.meets === 'past' : purpose.as === 'past'
  const [isBackUp, setIsBackUp] = useState(false)
  useEffect(() => setIsBackUp(Boolean(shot.back)), [shot.back])
  const shown = isBackUp && shot.back ? shot.back : shot.front

  return (
    <section className="c2-shot">
      {shown && (
        <div className="c2-object">
          <div className="c2-side">
            <div className="c2-face is-scan">
              <PictureCanvas picture={shown} />
            </div>
          </div>
        </div>
      )}
      <div className="c2-pills is-centered">
        {shown && (
          <button type="button" className="c2-pill" onClick={() => onChange(shown === shot.back ? { back: turnOver(shown) } : { front: turnOver(shown) })}>
            <TurnIcon />
            Está del revés
          </button>
        )}
        {shot.back ? (
          <button type="button" className="c2-pill" aria-pressed={isBackUp} onClick={() => setIsBackUp((value) => !value)}>
            {isBackUp ? 'Ver por delante' : 'Ver por detrás'}
          </button>
        ) : (
          shot.front && (
            <button type="button" className="c2-pill" onClick={onBack}>
              <CameraIcon />
              Por detrás
            </button>
          )
        )}
        {onRemove && (
          <button type="button" className="c2-pill is-danger" onClick={onRemove} aria-label="Descartar esta">
            <TrashIcon />
          </button>
        )}
      </div>

      {isNew && (!twin || shot.meets === 'other') && (
        <TextField label="Nombre" value={shot.name} onChange={(name) => onChange({ name })} placeholder={isBank ? 'Kutxabank, Revolut…' : 'Biblioteca, gimnasio…'} />
      )}
      {isNew && (
        <SelectField
          label="Qué es"
          value={shot.kind}
          options={CARD_KINDS}
          onChange={(value) => {
            const kind = value as CardKind
            const isOwnName = shot.name.trim() && !Object.values(DOCUMENT_NAMES).includes(shot.name)
            onChange({ kind, until: '', ...(isOwnName ? {} : { name: kind === 'CUSTOM' || kind === 'FINANCE' ? '' : DOCUMENT_NAMES[kind] }) })
          }}
        />
      )}
      {twin && (
        <Chips
          label={`Ya tienes «${localName(twin)}». Este es`}
          options={[
            { value: 'renew', label: 'El nuevo' },
            { value: 'past', label: 'Uno de antes' },
            { value: 'other', label: 'De otra persona' },
          ]}
          isOn={(value) => shot.meets === value}
          onPress={(meets) => onChange({ meets })}
        />
      )}
      <div className="c2-pair">
        {!isBank && <TextField label={isPast ? 'Lo tuviste desde' : 'Expedido el'} type="date" value={shot.from} onChange={(from) => onChange({ from })} />}
        {isBank ? (
          <TextField label="Caduca" value={shot.until} onChange={(until) => onChange({ until: /^\d{2}$/.test(until) && until.length > shot.until.length ? `${until}/` : until })} placeholder="MM/AA" inputMode="numeric" />
        ) : (
          <TextField label={isPast ? 'Hasta' : 'Caduca el'} type="date" value={shot.until} onChange={(until) => onChange({ until })} note={shot.until && !parseDay(shot.until) ? 'Esa fecha no existe.' : undefined} />
        )}
      </div>
    </section>
  )
}
