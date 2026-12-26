import { useEffect, useMemo, useRef, useState } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import { POPULAR_SERVICES } from '../../../src/data/popularServices'
import type { AccountAccessMethod, Platform, TwoFactorConfig, TwoFactorType } from '../../../src/types'
import { createEmptyAccount } from '../../../src/utils/account'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { generateId } from '../../../src/utils/id'
import { LOCAL_IDENTITY_EMAIL, identityMatchesEmail } from '../../../src/utils/identity'
import { getCanonicalPlatformName } from '../../../src/utils/platformUtils'
import { checkPasswordBreach, evaluatePassword } from '../../../src/utils/security'
import { passwordOf, toWalletAccounts, type WalletAccount } from '../../../src/core/account'
import { finishAccount, missingIn, withTwoFactorList } from '../../../src/core/editing'
import { useDraftFiles } from '../../../src/core/files/useDraftFiles'
import { AccountFront } from '../objects/AccountCard'
import { BrandMark } from '../objects/BrandMark'
import { CloseIcon, PlusIcon } from '../ui/icons'
import { Confirm } from '../ui/Sheet'
import { AreaField, Chips, FormSection, SecretField, TextField, Toggle } from './fields'
import { FilesField } from './FilesField'
import { FormScreen } from './FormScreen'
import { CustomFields } from './CustomFields'

export type AccountTarget =
  | { mode: 'create'; identityId: string | null; newEmail: string; name: string; username: string }
  | { mode: 'edit'; account: WalletAccount }

interface AccountEditorProps {
  target: AccountTarget
  onClose: () => void
  onSaved: (id: string, identityId: string) => void
}

const NEW = 'new'
const NO_EMAIL = 'none'
const SSO = ['Google', 'Apple', 'Microsoft', 'Facebook', 'GitHub', 'LinkedIn']
const SECOND_STEPS: { value: Exclude<TwoFactorType, 'NONE'>; label: string }[] = [
  { value: 'TOTP', label: 'App de códigos' },
  { value: 'SMS', label: 'SMS' },
  { value: 'EMAIL', label: 'Correo' },
  { value: 'PIN', label: 'PIN' },
]

export default function AccountEditor({ target, onClose, onSaved }: AccountEditorProps) {
  const vault = useVault()
  const latest = useRef(vault)
  latest.current = vault
  const { identities } = vault
  const { showToast } = useToast()
  const isNew = target.mode === 'create'
  const before = isNew ? null : target.account.platform

  const [account, setAccount] = useState<Platform>(() =>
    before ? withTwoFactorList(before) : { ...createEmptyAccount(), name: target.mode === 'create' ? target.name : '', username: target.mode === 'create' ? target.username : '' },
  )
  const startOwner = target.mode === 'edit' ? target.account.identityId : target.newEmail || !target.identityId ? NEW : target.identityId
  const [owner, setOwner] = useState(startOwner)
  const [newEmail, setNewEmail] = useState(target.mode === 'create' ? target.newEmail : '')
  const [isChecked, setIsChecked] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [showAll, setShowAll] = useState(!isNew)
  const start = useRef(account)
  const draft = useDraftFiles()
  const isDirty = account !== start.current || owner !== startOwner || (owner === NEW && newEmail !== '' && !(target.mode === 'create' && newEmail === target.newEmail))

  const set = (changes: Partial<Platform>) => setAccount((prev) => ({ ...prev, ...changes }))
  const password = passwordOf(account)
  const breaches = useBreaches(password, before)

  // ---- Cómo se entra -----------------------------------------------------------------------
  const methods = account.accessMethods
  const has = (type: AccountAccessMethod['type']) => methods.some((method) => method.type === type)
  const sso = methods.find((method) => method.type === 'SSO')
  const link = methods.find((method) => method.type === 'MAGIC_LINK')
  const toggleMethod = (type: AccountAccessMethod['type']) => {
    if (has(type)) return set({ accessMethods: methods.filter((method) => method.type !== type) })
    const id = generateId()
    const made: AccountAccessMethod =
      type === 'PASSWORD' ? { id, type, password: '' } : type === 'SSO' ? { id, type, providers: [], email: null } : type === 'MAGIC_LINK' ? { id, type, email: null } : { id, type: 'PASSKEY' }
    set({ accessMethods: [...methods, made] })
  }
  const setMethod = (type: AccountAccessMethod['type'], changes: object) =>
    set({ accessMethods: methods.map((method) => (method.type === type ? ({ ...method, ...changes } as AccountAccessMethod) : method)) })
  const setPassword = (value: string) => {
    if (has('PASSWORD')) setMethod('PASSWORD', { password: value })
    else set({ accessMethods: [{ id: generateId(), type: 'PASSWORD', password: value }, ...methods] })
  }

  const secondSteps = account.twoFactorAuths ?? []
  const setStep = (id: string, changes: Partial<TwoFactorConfig>) => set({ twoFactorAuths: secondSteps.map((step) => (step.id === id ? { ...step, ...changes } : step)) })

  // ---- De quién es ---------------------------------------------------------------------------
  const noEmail = identities.find((identity) => identity.email === LOCAL_IDENTITY_EMAIL)
  const owners = [
    ...identities.filter((identity) => identity !== noEmail).map((identity) => ({ value: identity.id, label: identity.email })),
    { value: noEmail?.id ?? NO_EMAIL, label: 'Sin correo' },
  ]
  const ownerEmail = owner === NEW ? newEmail.trim() : owner === NO_EMAIL || owner === noEmail?.id ? LOCAL_IDENTITY_EMAIL : (identities.find((identity) => identity.id === owner)?.email ?? '')

  /** La identidad de destino, creada si hace falta. Se espera a que la bóveda la tenga. */
  const settleOwner = async (): Promise<string> => {
    if (owner !== NEW && owner !== NO_EMAIL) return owner
    const email = owner === NO_EMAIL ? LOCAL_IDENTITY_EMAIL : newEmail.trim()
    const known = identities.find((identity) => identityMatchesEmail(identity, email))
    const { id } = known ?? (await vault.addIdentity(email))
    for (let tries = 0; tries < 40 && !latest.current.identities.some((identity) => identity.id === id); tries += 1) await new Promise((resolve) => window.setTimeout(resolve, 25))
    return id
  }

  const save = async () => {
    const problem = missingIn(account) ?? (owner === NEW && !newEmail.includes('@') ? 'Escribe el correo de la identidad nueva.' : null)
    if (problem) return showToast(problem, 'error')
    setIsBusy(true)
    try {
      const attachments = await draft.settle(account.attachments ?? [], Boolean(account.isLocalOnly))
      const ready = finishAccount({ ...account, attachments, name: getCanonicalPlatformName(account.name.trim()) }, before, { isChecked, breaches: breaches.count })
      const ownerId = await settleOwner()
      if (target.mode === 'create') await latest.current.addPlatform(ownerId, ready)
      else if (ownerId === target.account.identityId) await latest.current.updatePlatform(ownerId, ready.id, ready)
      else {
        // Primero se guarda en el correo nuevo: si algo falla, la cuenta no se pierde.
        await latest.current.addPlatform(ownerId, ready)
        for (let tries = 0; tries < 40 && !latest.current.identities.some(({ id, platforms }) => id === ownerId && platforms.some((item) => item.id === ready.id)); tries += 1) await new Promise((resolve) => window.setTimeout(resolve, 25))
        await latest.current.deletePlatform(target.account.identityId, ready.id)
      }
      draft.saved()
      onSaved(ready.id, ownerId)
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo guardar la cuenta.'), 'error')
      setIsBusy(false)
    }
  }

  const remove = async () => {
    if (target.mode !== 'edit') return
    setIsBusy(true)
    try {
      await vault.deletePlatform(target.account.identityId, account.id)
      draft.discard(account.attachments ?? [])
      showToast('Cuenta borrada.', 'success')
      onClose()
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo borrar la cuenta.'), 'error')
      setIsBusy(false)
    }
  }

  // La muestra no cambia de logotipo a cada letra: así no se pide a nadie el icono de «Ama».
  const settledName = useSettled(account.name, 450)
  const preview = useMemo(() => {
    const [shown] = toWalletAccounts([{ id: 'x', email: ownerEmail || LOCAL_IDENTITY_EMAIL, platforms: [{ ...account, name: settledName || 'Nueva cuenta' }], createdAt: '', updatedAt: '' }])
    return shown
  }, [account, settledName, ownerEmail])

  return (
    <FormScreen
      title={isNew ? 'Nueva cuenta' : 'Editar cuenta'}
      action="Guardar"
      isDirty={isDirty}
      isBusy={isBusy}
      onSave={() => void save()}
      onClose={() => {
        draft.cancelled()
        onClose()
      }}
      preview={<AccountFront account={preview} isLit={false} />}
    >
      <Service value={account.name} onChange={(name) => set({ name })} autoFocus={isNew && !account.name} />

      <FormSection title="Identidad" note="El correo con el que te registraste.">
        <div className="c2-chips" role="group" aria-label="Identidad">
          {owners.map((option) => (
            <button key={option.value} type="button" aria-pressed={owner === option.value} onClick={() => setOwner(option.value)}>
              {option.label}
            </button>
          ))}
          <button type="button" className="is-new" aria-pressed={owner === NEW} onClick={() => setOwner(NEW)}>
            <PlusIcon />
            Nueva identidad
          </button>
        </div>
        {owner === NEW && <TextField label="Correo nuevo" type="email" inputMode="email" value={newEmail} onChange={setNewEmail} placeholder="ane@ejemplo.com" autoFocus={Boolean(account.name)} />}
      </FormSection>

      <FormSection title="Para entrar">
        <TextField label="Usuario" value={account.username} onChange={(username) => set({ username })} placeholder={ownerEmail && ownerEmail !== LOCAL_IDENTITY_EMAIL ? ownerEmail : 'Nombre de usuario'} isCode={false} />
        {has('PASSWORD') && (
          <SecretField label="Contraseña" value={password} onChange={setPassword} canGenerate note={<Strength password={password} breaches={breaches} />} />
        )}
        <Chips
          label="Se entra con"
          options={[
            { value: 'PASSWORD', label: 'Contraseña' },
            { value: 'SSO', label: 'Otra cuenta' },
            { value: 'PASSKEY', label: 'Llave de acceso' },
            { value: 'MAGIC_LINK', label: 'Enlace al correo' },
          ]}
          isOn={has}
          onPress={toggleMethod}
        />
        {sso?.type === 'SSO' && (
          <>
            <Chips
              label="Qué cuenta"
              options={[...new Set([...SSO, ...sso.providers])].map((name) => ({ value: name, label: name }))}
              isOn={(name) => sso.providers.includes(name)}
              onPress={(name) => setMethod('SSO', { providers: sso.providers.includes(name) ? sso.providers.filter((other) => other !== name) : [...sso.providers, name] })}
            >
              <AddChip label="Otra" onAdd={(name) => setMethod('SSO', { providers: [...new Set([...sso.providers, name])] })} />
            </Chips>
            <TextField label="Correo de esa cuenta" type="email" value={sso.email ?? ''} onChange={(email) => setMethod('SSO', { email })} placeholder={ownerEmail.includes('@') ? ownerEmail : ''} />
          </>
        )}
        {link?.type === 'MAGIC_LINK' && (
          <TextField label="El enlace llega a" type="email" value={link.email ?? ''} onChange={(email) => setMethod('MAGIC_LINK', { email })} placeholder={ownerEmail.includes('@') ? ownerEmail : ''} />
        )}
        {password && <Toggle label="Ya he comprobado que funciona" isOn={isChecked} onChange={setIsChecked} />}
      </FormSection>

      {!showAll && (
        <button type="button" className="c2-more" onClick={() => setShowAll(true)}>
          Segundo paso, notas, archivos y más
        </button>
      )}

      {showAll && (
        <>
          <FormSection
            title="Segundo paso"
            action={
              <label className="c2-add-menu">
                <PlusIcon />
                Añadir
                <select
                  value=""
                  aria-label="Añadir un segundo paso"
                  onChange={(event) => set({ twoFactorAuths: [...secondSteps, { id: generateId(), type: event.target.value as TwoFactorType, secret: '', pin: '', phone: '', authenticatorApp: '' }] })}
                >
                  <option value="" disabled>
                    Elige cuál
                  </option>
                  {SECOND_STEPS.map((step) => (
                    <option key={step.value} value={step.value}>
                      {step.label}
                    </option>
                  ))}
                </select>
              </label>
            }
          >
            {secondSteps.map((step) => (
              <div key={step.id} className="c2-item">
                <button type="button" className="c2-tool" aria-label="Quitar este segundo paso" onClick={() => set({ twoFactorAuths: secondSteps.filter((other) => other.id !== step.id) })}>
                  <CloseIcon />
                </button>
                {step.type === 'TOTP' && (
                  <>
                    <SecretField label="Clave de configuración" value={step.secret ?? ''} onChange={(secret) => setStep(step.id, { secret })} placeholder="JBSW Y3DP…" note="La que da la web junto al QR. Con ella, el código sale en la tarjeta." />
                    <TextField label="App que usas" value={step.authenticatorApp ?? ''} onChange={(authenticatorApp) => setStep(step.id, { authenticatorApp })} placeholder="Opcional" />
                  </>
                )}
                {step.type === 'SMS' && <TextField label="El SMS llega a" type="tel" value={step.phone ?? ''} onChange={(phone) => setStep(step.id, { phone })} placeholder="600 000 000" />}
                {step.type === 'EMAIL' && <TextField label="El código llega a" type="email" value={step.phone ?? ''} onChange={(phone) => setStep(step.id, { phone })} placeholder="ane@ejemplo.com" />}
                {step.type === 'PIN' && <SecretField label="PIN" value={step.pin ?? ''} onChange={(pin) => setStep(step.id, { pin })} inputMode="numeric" />}
              </div>
            ))}
            <Toggle label="Llave física" note="YubiKey o parecida." isOn={account.hardwareKey} onChange={(hardwareKey) => set({ hardwareKey })} />
          </FormSection>

          <FormSection title="Notas y etiquetas">
            <AreaField label="Notas" value={account.notes ?? ''} onChange={(notes) => set({ notes })} placeholder="Lo que quieras recordar" />
            <Tags tags={account.tags ?? []} onChange={(tags) => set({ tags })} />
          </FormSection>

          <FormSection title="Por si pierdes el acceso">
            <AreaField label="Códigos de emergencia" value={account.recoveryCodes ?? ''} onChange={(recoveryCodes) => set({ recoveryCodes })} placeholder="Los de un solo uso que da la web" isCode />
            <TextField label="Teléfono" type="tel" value={account.linkedPhone ?? ''} onChange={(linkedPhone) => set({ linkedPhone })} />
            <TextField label="A nombre de" value={account.fullName ?? ''} onChange={(fullName) => set({ fullName })} />
            <TextField label="Fecha de nacimiento que pusiste" type="date" value={account.birthDate ?? ''} onChange={(birthDate) => set({ birthDate })} />
            <TextField label="Cuenta creada el" type="date" value={account.accountCreatedAt ?? ''} onChange={(accountCreatedAt) => set({ accountCreatedAt })} />
          </FormSection>

          <FormSection
            title="Claves de API"
            action={
              <button type="button" className="c2-add-menu" onClick={() => set({ apiKeys: [...(account.apiKeys ?? []), { id: generateId(), nombre: '', descripcion: '', valor: '' }] })}>
                <PlusIcon />
                Añadir
              </button>
            }
          >
            {(account.apiKeys ?? []).map((key) => {
              const change = (changes: Partial<typeof key>) => set({ apiKeys: account.apiKeys!.map((other) => (other.id === key.id ? { ...other, ...changes } : other)) })
              return (
                <div key={key.id} className="c2-item">
                  <button type="button" className="c2-tool" aria-label="Quitar esta clave" onClick={() => set({ apiKeys: account.apiKeys!.filter((other) => other.id !== key.id) })}>
                    <CloseIcon />
                  </button>
                  <TextField label="Nombre" value={key.nombre} onChange={(nombre) => change({ nombre })} placeholder="Producción" />
                  <SecretField label="Clave" value={key.valor} onChange={(valor) => change({ valor })} />
                  <TextField label="Para qué es" value={key.descripcion} onChange={(descripcion) => change({ descripcion })} placeholder="Opcional" />
                </div>
              )
            })}
          </FormSection>

          <CustomFields fields={account.customFields ?? []} onChange={(customFields) => set({ customFields })} />

          <FormSection title="Archivos">
            <FilesField files={account.attachments ?? []} onChange={(attachments) => set({ attachments })} draft={draft} />
          </FormSection>

          <FormSection title="Privacidad">
            <Toggle label="Solo en este dispositivo" note="No se sube a la nube. Si pierdes el móvil, se pierde." isOn={Boolean(account.isLocalOnly)} onChange={(isLocalOnly) => set({ isLocalOnly })} />
            <Toggle label="Ocultar en modo viaje" isOn={Boolean(account.sensitive)} onChange={(sensitive) => set({ sensitive })} />
            <Toggle label="No avisar si es débil o repetida" isOn={Boolean(account.ignoreWeakPasswordWarning)} onChange={(ignoreWeakPasswordWarning) => set({ ignoreWeakPasswordWarning })} />
          </FormSection>

          {!isNew && (
            <button type="button" className="c2-delete" onClick={() => setIsDeleting(true)}>
              Borrar cuenta
            </button>
          )}
        </>
      )}

      {isDeleting && (
        <Confirm
          title={`¿Borrar ${before?.name}?`}
          text="Se borra con su contraseña y sus notas, aquí y en la nube. No se puede deshacer."
          action="Borrar cuenta"
          isDanger
          isBusy={isBusy}
          onConfirm={() => void remove()}
          onCancel={() => setIsDeleting(false)}
        />
      )}
    </FormScreen>
  )
}

// ---- Piezas de este formulario ------------------------------------------------------------------

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** De qué web o app es. Mientras se escribe, propone las conocidas. */
function Service({ value, onChange, autoFocus }: { value: string; onChange: (name: string) => void; autoFocus: boolean }) {
  const [isTyping, setIsTyping] = useState(false)
  const matches = useMemo(() => {
    const query = fold(value)
    if (!isTyping || !query) return []
    const starts = POPULAR_SERVICES.filter((service) => fold(service.name).startsWith(query))
    const has = query.length > 2 ? POPULAR_SERVICES.filter((service) => !starts.includes(service) && fold(service.name).includes(query)) : []
    return [...starts, ...has].filter((service) => service.name !== value).slice(0, 5)
  }, [value, isTyping])
  return (
    <div
      className="c2-service"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsTyping(false)
      }}
    >
      <TextField
        label="Web o app"
        value={value}
        onChange={(name) => {
          setIsTyping(true)
          onChange(name)
        }}
        placeholder="Netflix, Renfe…"
        autoFocus={autoFocus}
      />
      {matches.length > 0 && (
        <div className="c2-matches">
          {matches.map((service) => (
            <button
              key={service.name}
              type="button"
              onClick={() => {
                onChange(service.name)
                setIsTyping(false)
              }}
            >
              <BrandMark name={service.name} />
              <span>{service.name}</span>
              <small>{service.domain.split('/')[0]}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

interface Breaches {
  count: number | null
  isLooking: boolean
}

/** Mira si la contraseña ha salido en filtraciones. Solo viajan cinco letras de su huella, nunca la contraseña. */
function useBreaches(password: string, before: Platform | null): Breaches {
  const [state, setState] = useState<Breaches>({ count: before?.exposedBreachCount ?? null, isLooking: false })
  const old = useRef(before ? passwordOf(before) : '')
  useEffect(() => {
    if (!password) return setState({ count: null, isLooking: false })
    if (password === old.current) return setState({ count: before?.exposedBreachCount ?? null, isLooking: false })
    let isGone = false
    setState({ count: null, isLooking: true })
    const timer = window.setTimeout(() => {
      checkPasswordBreach(password).then(
        (count) => !isGone && setState({ count, isLooking: false }),
        () => !isGone && setState({ count: null, isLooking: false }),
      )
    }, 700)
    return () => {
      isGone = true
      window.clearTimeout(timer)
    }
  }, [password, before])
  return state
}

function Strength({ password, breaches }: { password: string; breaches: Breaches }) {
  if (!password) return null
  const { isWeak, reasons } = evaluatePassword(password)
  const isLeaked = (breaches.count ?? 0) > 0
  const text = isLeaked ? `Ha salido en ${breaches.count!.toLocaleString('es-ES')} filtraciones. Usa otra.` : isWeak ? `Débil: ${reasons[0]?.toLowerCase() ?? 'es fácil de adivinar'}.` : breaches.isLooking ? 'Buena. Mirando si ha salido en filtraciones…' : 'Buena.'
  return <span className={`c2-strength${isLeaked || isWeak ? ' is-bad' : ''}`}>{text}</span>
}

function Tags({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  return (
    <div className="c2-field">
      <span className="c2-field-label">Etiquetas</span>
      <div className="c2-chips">
        {tags.map((tag) => (
          <button key={tag} type="button" onClick={() => onChange(tags.filter((other) => other !== tag))} aria-label={`Quitar ${tag}`}>
            {tag}
            <CloseIcon />
          </button>
        ))}
        <AddChip label="Etiqueta" onAdd={(tag) => onChange([...new Set([...tags, tag.toLowerCase()])])} />
      </div>
    </div>
  )
}

function AddChip({ label, onAdd }: { label: string; onAdd: (text: string) => void }) {
  const [text, setText] = useState<string | null>(null)
  if (text === null)
    return (
      <button type="button" className="is-new" onClick={() => setText('')}>
        <PlusIcon />
        {label}
      </button>
    )
  const finish = () => {
    if (text.trim()) onAdd(text.trim())
    setText(null)
  }
  return (
    <input
      className="c2-chip-input"
      value={text}
      autoFocus
      aria-label={label}
      onChange={(event) => setText(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          finish()
        } else if (event.key === 'Escape') {
          event.stopPropagation()
          setText(null)
        }
      }}
    />
  )
}

function useSettled(value: string, delay: number): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}
