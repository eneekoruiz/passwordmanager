import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useVault } from '../context/VaultContext'
import {
  collectFromHelen,
  dropFromHelen,
  forgetInHelen,
  HELEN_ITEM_ID,
  HELEN_ORIGIN,
  isSaved,
  itemFromLink,
  linkFromItems,
  newSalt,
  pairWithHelen,
  placesFor,
  putInPlace,
  sitesOf,
  tellHelen,
  unlinkHelen,
  wifiFrom,
  type HelenLink,
  type HelenSecret,
} from '../services/helen'
import type { Identity, LocalVaultItem } from '../types'
import { getFriendlyErrorMessage } from '../utils/errors'
import { FormField, inputClassName } from './ui/FormField'
import { useToast } from './ui/ToastProvider'

const MAIN = 'vault-button-primary min-h-11 rounded-2xl px-5 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-50'
const PLAIN = 'min-h-11 rounded-2xl bg-slate-100 px-4 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-200 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'

const SHARE = 'Solo le llega una huella de cada nombre, nunca usuarios ni contraseñas. Así no te avisa de las que ya están.'
/** Lo que se espera sin cambios antes de contárselo: así no sale una petición por cada toque. */
const CALM = 4_000

const nameOf = ({ what, service }: HelenSecret) => `${what === 'contraseña' ? 'una' : 'un'} ${what} de ${service}`

/** Avisa de lo que se ha guardado desde Helen. Nada entra en la bóveda sin tocar Guardar. */
export function HelenInbox() {
  const { identities, localItems, isVaultLoaded, saveIdentity, saveLocalItem } = useVault()
  const { showToast } = useToast()
  const link = linkFromItems(localItems)
  const { code = '', privateKey = '', share, salt } = link ?? {}
  const choose = useShare()
  const [secrets, setSecrets] = useState<HelenSecret[]>([])
  const [broken, setBroken] = useState<string[]>([])
  const [later, setLater] = useState(false)

  // Al desbloquear y cada vez que se vuelve a la app. Sin conexión no se dice nada: lo que haya sigue esperando.
  useEffect(() => {
    if (!code) return
    let gone = false
    const look = () => {
      if (document.visibilityState !== 'visible') return
      collectFromHelen({ code, privateKey }).then(
        (found) => {
          if (gone) return
          setSecrets(found.secrets)
          setBroken(found.broken)
          setLater(false)
        },
        () => {},
      )
    }
    look()
    document.addEventListener('visibilitychange', look)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', look)
      setSecrets([])
      setBroken([])
    }
  }, [code, privateKey])

  // Se borra del buzón lo que ya se ve guardado en la bóveda, no antes. Si falla, la próxima vez pasará lo mismo.
  useEffect(() => {
    if (!isVaultLoaded) return
    const saved = secrets.filter((secret) => isSaved(secret, identities, localItems))
    if (!saved.length) return
    for (const { id } of saved) dropFromHelen({ code, privateKey }, id).catch(() => {})
    setSecrets((all) => all.filter((secret) => !saved.includes(secret)))
  }, [secrets, identities, localItems, isVaultLoaded, code, privateKey])

  // Con permiso, al abrir la bóveda y cuando cambian las cuentas. Si falla, no molesta: irá la próxima vez.
  const sites = useMemo(() => JSON.stringify(sitesOf(identities)), [identities])
  useEffect(() => {
    if (!isVaultLoaded || !share) return
    const timer = setTimeout(() => void tellHelen({ code, privateKey, share, salt }, JSON.parse(sites) as string[]).catch(() => {}), CALM)
    return () => clearTimeout(timer)
  }, [sites, isVaultLoaded, code, privateKey, share, salt])

  const discard = async (id: string) => {
    try {
      await dropFromHelen({ code, privateKey }, id)
      setSecrets((all) => all.filter((secret) => secret.id !== id))
      setBroken((all) => all.filter((other) => other !== id))
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se ha podido borrar. Prueba otra vez.'), 'error')
    }
  }

  const [secret] = secrets
  const total = secrets.length + broken.length
  const asking = Boolean(link) && share === undefined && isVaultLoaded
  if (!link || ((later || !total) && !asking)) return null
  return (
    <section
      aria-label="De Helen"
      aria-live="polite"
      className="fixed inset-x-3 bottom-[calc(max(.7rem,env(safe-area-inset-bottom))_+_5rem)] z-[80] mx-auto max-h-[70dvh] max-w-md overflow-y-auto rounded-3xl border border-border-subtle bg-surface-elevated p-5 text-left shadow-2xl lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[400px]"
    >
      {later || !total ? (
        <>
          <h2 className="text-base font-bold text-text-primary dark:text-white">¿Le digo a Helen en qué sitios tienes cuenta?</h2>
          <p className="mt-1 text-sm text-text-secondary">{SHARE}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button type="button" className={MAIN} onClick={() => void choose(link, true)}>
              Sí
            </button>
            <button type="button" className={PLAIN} onClick={() => void choose(link, false)}>
              No
            </button>
          </div>
        </>
      ) : secret ? (
        <Notice
          key={secret.id}
          secret={secret}
          more={total - 1}
          onSave={(where) => ('platforms' in where ? saveIdentity(where) : saveLocalItem(where))}
          onDiscard={() => discard(secret.id)}
          onLater={() => setLater(true)}
        />
      ) : (
        <>
          <h2 className="text-base font-bold text-text-primary dark:text-white">Helen te ha dejado algo que no se puede abrir</h2>
          <p className="mt-1 text-sm text-text-secondary">Se cifró para una conexión de antes. Bórralo y guárdalo otra vez desde ella.</p>
          <button type="button" className={`${PLAIN} mt-4`} onClick={() => void discard(broken[0])}>
            Borrarlo
          </button>
        </>
      )}
    </section>
  )
}

/** Guarda la elección junto a la conexión, para que valga en todos los dispositivos. Al decir que no, Helen olvida. */
function useShare() {
  const { saveLocalItem } = useVault()
  const { showToast } = useToast()
  return async (link: HelenLink, share: boolean) => {
    try {
      if (!share) await forgetInHelen(link)
      await saveLocalItem(itemFromLink({ ...link, share, salt: link.salt || newSalt() }))
    } catch (error) {
      // Si no había nada que olvidar, que Helen no conteste no impide guardar el no.
      if (!share && link.share === undefined) await saveLocalItem(itemFromLink({ ...link, share, salt: newSalt() })).catch(() => {})
      else showToast(getFriendlyErrorMessage(error, 'No se ha podido. Prueba otra vez.'), 'error')
    }
  }
}

function Notice({ secret, more, onSave, onDiscard, onLater }: {
  secret: HelenSecret
  more: number
  onSave: (where: Identity | LocalVaultItem) => Promise<void>
  onDiscard: () => Promise<void>
  onLater: () => void
}) {
  const { identities, localItems } = useVault()
  const wifi = useMemo(() => wifiFrom(secret, localItems), [secret, localItems])
  const { places, best } = useMemo(() => placesFor(identities, secret), [identities, secret])
  const [placeId, setPlaceId] = useState(best)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const place = places.find(({ id }) => id === placeId)

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    // Si guardar falla, la bóveda ya lo cuenta y esto sigue aquí para otro intento.
    await work().catch(() => {})
    setBusy(false)
  }

  return (
    <>
      <h2 className="break-words text-base font-bold text-text-primary dark:text-white">Helen te ha dejado {nameOf(secret)}</h2>
      {secret.user && <p className="mt-1 break-words text-sm text-text-secondary">{secret.user}</p>}
      {secret.note && <p className="mt-1 whitespace-pre-line break-words text-sm text-text-secondary">{secret.note}</p>}
      {wifi ? (
        <p className="mt-3 text-sm text-text-secondary">{localItems.some(({ id }) => id === wifi.id) ? `Se cambia la de tu Wi-Fi «${wifi.title}», y la de antes queda apuntada en ella.` : 'Va con tus redes Wi-Fi.'}</p>
      ) : (
        <label className="mt-3 block">
          <span className="mb-1.5 block text-sm font-semibold text-text-secondary">Dónde guardarla</span>
          <select value={placeId} onChange={(event) => setPlaceId(event.target.value)} className={inputClassName}>
            {!best && <option value="">Elige cuál</option>}
            {places.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" className={MAIN} disabled={busy || (!wifi && !place)} onClick={() => void run(() => onSave(wifi ?? putInPlace(place!, secret)))}>
          {busy ? 'Un momento…' : 'Guardar'}
        </button>
        <button type="button" className={PLAIN} disabled={busy} onClick={() => (sure ? void run(onDiscard) : setSure(true))}>
          {sure ? 'Sí, borrarla' : 'Descartar'}
        </button>
        <button type="button" className="min-h-11 px-3 text-sm font-bold text-text-secondary" onClick={onLater}>
          Luego
        </button>
      </div>
      {more > 0 && <p className="mt-3 text-xs text-text-tertiary">{more === 1 ? 'Hay otra esperando.' : `Hay otras ${more} esperando.`}</p>}
    </>
  )
}

/** En Ajustes: se pega una vez el código que da Helen. */
export function HelenLinkSettings() {
  const { localItems, saveLocalItem, deleteLocalItem } = useVault()
  const { showToast } = useToast()
  const link = linkFromItems(localItems)
  const choose = useShare()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)

  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true)
    try {
      await work()
      showToast(done, 'success')
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se ha podido. Prueba otra vez.'), 'error')
    }
    setBusy(false)
    setSure(false)
  }

  const connect = async (event: FormEvent) => {
    event.preventDefault()
    await run(async () => {
      const made = await pairWithHelen(code)
      try {
        await saveLocalItem(itemFromLink(made))
      } catch (error) {
        await unlinkHelen(made).catch(() => {})
        throw error
      }
      setCode('')
    }, 'Conectado con Helen')
  }

  if (link)
    return (
      <div className="space-y-4 text-left">
        <p className="text-sm leading-relaxed text-text-secondary">
          Conectado. Lo que guardes desde Helen llega cifrado con una clave que solo está en esta bóveda, y aquí decides si lo guardas. Helen no puede ver nada de lo que hay dentro.
        </p>
        <label className="flex min-h-11 items-start gap-3 text-sm leading-relaxed text-text-secondary">
          <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={link.share === true} disabled={busy} onChange={(event) => void choose(link, event.target.checked)} />
          <span>
            <span className="block font-semibold text-text-primary dark:text-white">Decirle en qué sitios tienes cuenta</span>
            {SHARE}
          </span>
        </label>
        <button
          type="button"
          className={PLAIN}
          disabled={busy}
          onClick={() =>
            sure
              ? void run(async () => {
                  await unlinkHelen(link)
                  await deleteLocalItem(HELEN_ITEM_ID)
                }, 'Desconectado de Helen')
              : setSure(true)
          }
        >
          {sure ? 'Sí, y borrar lo que espere' : 'Desconectar'}
        </button>
      </div>
    )
  return (
    <form className="space-y-4 text-left" onSubmit={(event) => void connect(event)}>
      <p className="text-sm leading-relaxed text-text-secondary">
        Para que lo que guardes desde Helen llegue aquí. En los ajustes de{' '}
        <a className="font-semibold text-text-primary underline" href={`${HELEN_ORIGIN}/settings`} target="_blank" rel="noopener noreferrer">
          Helen
        </a>
        , abre «Gestor de contraseñas», crea el código y pégalo.
      </p>
      <FormField label="Código" value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="hlv_…" required />
      <button type="submit" className={MAIN} disabled={busy || !code.trim()}>
        {busy ? 'Conectando…' : 'Conectar'}
      </button>
    </form>
  )
}
