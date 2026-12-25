import { useState, FormEvent } from 'react'
import type { Platform } from '../types'
import { db, auth } from '../services/firebase'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { hashEmailForDirectory } from '../utils/security'
import { generateId } from '../utils/id'
import { generateSymmetricLinkKey, encryptForLink } from '../crypto/symmetric'
import { useToast } from './ui/ToastProvider'
import { BottomSheet } from './ui/BottomSheet'

export type SharePayload =
  | { type: 'single'; platform: Platform; identityEmail?: string }
  | { type: 'bundle'; bundleName: string; platforms: (Platform & { identityEmail?: string })[] }

interface ShareModalProps {
  payload: SharePayload
  onClose: () => void
}

type ShareMode = 'p2p' | 'link'
type ExpirationType = '1h' | '24h' | '7d' | 'never' | 'burn' | 'custom'

function payloadLabel(payload: SharePayload): string {
  if (payload.type === 'single') return payload.platform.name
  return `${payload.bundleName} (${payload.platforms.length} plataformas)`
}

function buildPayloadString(
  payload: SharePayload, 
  hidePassword?: boolean,
  options?: { includeTotp: boolean; includeNotes: boolean; includeCustomFields: boolean }
): string {
  const senderEmail = auth?.currentUser?.email || 'Usuario de Contras'

  const filterPlatform = (p: Platform) => {
    const newP = { ...p, id: generateId() } as any
    delete newP.identityId
    // Los archivos no se pueden abrir desde otra cuenta, y ahora llevan dentro su llave: no se mandan.
    delete newP.attachments
    if (!options?.includeTotp) {
      delete newP.twoFactorAuth
      delete newP.twoFactorAuths
    }
    if (!options?.includeNotes) delete newP.notes
    if (!options?.includeCustomFields) delete newP.customFields
    return newP as Platform
  }

  if (payload.type === 'single') {
    return JSON.stringify({
      type: 'single',
      senderEmail,
      identityEmail: payload.identityEmail,
      hidePassword,
      data: filterPlatform(payload.platform)
    })
  }
  return JSON.stringify({
    type: 'bundle',
    senderEmail,
    bundleName: payload.bundleName,
    hidePassword,
    data: payload.platforms.map(p => filterPlatform(p))
  })
}

export function ShareModal({ payload, onClose }: ShareModalProps) {
  const { showToast } = useToast()
  const [mode, setMode] = useState<ShareMode>('link')
  const [hidePassword, setHidePassword] = useState(false)
  
  // Granular Options
  const [includeTotp, setIncludeTotp] = useState(true)
  const [includeNotes, setIncludeNotes] = useState(true)
  const [includeCustomFields, setIncludeCustomFields] = useState(true)
  const [excludedPlatformIds, setExcludedPlatformIds] = useState<Set<string>>(new Set())

  // P2P State
  const [email, setEmail] = useState('')
  const [p2pStatus, setP2pStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [p2pErrorMessage, setP2pErrorMessage] = useState('')

  // Link State
  const [expiration, setExpiration] = useState<ExpirationType>('24h')
  const [customExpirationDate, setCustomExpirationDate] = useState('')
  const [linkStatus, setLinkStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [linkErrorMessage, setLinkErrorMessage] = useState('')
  const [generatedLink, setGeneratedLink] = useState('')
  const [copied, setCopied] = useState(false)

  const handleP2PShare = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !email.includes('@')) return

    setP2pStatus('loading')
    setP2pErrorMessage('')

    try {
      if (!db) throw new Error('Firebase no está inicializado.')

      const emailHash = await hashEmailForDirectory(email)
      const directoryRef = doc(db, 'directory', emailHash)
      const directorySnap = await getDoc(directoryRef)

      if (!directorySnap.exists()) {
        setP2pStatus('error')
        setP2pErrorMessage('Este correo no está registrado en Contras o no tiene sincronización en la nube activa.')
        return
      }

      const recipientUid = directorySnap.data()?.uid
      if (!recipientUid) throw new Error('Datos del directorio corruptos.')

      const publicKeyRef = doc(db, 'publicKeys', recipientUid)
      const publicKeySnap = await getDoc(publicKeyRef)

      if (!publicKeySnap.exists()) {
        setP2pStatus('error')
        setP2pErrorMessage('El destinatario aún no ha generado sus llaves de cifrado.')
        return
      }

      const recipientPublicKeyJwk = publicKeySnap.data()?.publicKey
      const { importKeyFromJwkString, encryptWithPublicKey } = await import('../crypto/asymmetric')
      const publicKey = await importKeyFromJwkString(recipientPublicKeyJwk, 'public')
      const payloadString = buildPayloadString(payload, false, { includeTotp, includeNotes, includeCustomFields })
      const encryptedData = await encryptWithPublicKey(publicKey, payloadString)

      const shareId = generateId()
      const label = payload.type === 'single' ? payload.platform.name : `Bundle: ${payload.bundleName}`
      const currentUser = auth?.currentUser
      if (!currentUser?.uid) throw new Error('Debes estar autenticado para compartir. Recarga la app e inicia sesión.')
      await setDoc(doc(db, 'shares', shareId), {
        id: shareId,
        recipientUid,
        recipientEmail: email,
        senderUid: currentUser.uid,
        senderEmail: currentUser.email || '',
        platformName: label,
        payloadType: payload.type,
        encryptedPayload: encryptedData,
        createdAt: new Date().toISOString()
      })

      setP2pStatus('success')
    } catch (error: any) {
      console.error('Error sharing p2p:', error)
      setP2pStatus('error')
      setP2pErrorMessage(error.message || 'Error desconocido al intentar compartir.')
    }
  }

  const handleLinkShare = async (e: FormEvent) => {
    e.preventDefault()
    setLinkStatus('loading')
    setLinkErrorMessage('')

    try {
      if (!db) throw new Error('Firebase no está inicializado.')

      const { key, base64Key } = await generateSymmetricLinkKey()
      const filteredPayload = payload.type === 'bundle'
        ? { ...payload, platforms: payload.platforms.filter(p => !excludedPlatformIds.has(p.id)) }
        : payload

      if (filteredPayload.type === 'bundle' && filteredPayload.platforms.length === 0) {
        throw new Error('Debes seleccionar al menos una plataforma para compartir.')
      }

      const payloadString = buildPayloadString(filteredPayload, hidePassword, { includeTotp, includeNotes, includeCustomFields })
      const { iv, ciphertext } = await encryptForLink(key, payloadString)

      const burnAfterRead = expiration === 'burn'
      let expiresAt: number | null = null
      if (!burnAfterRead && expiration !== 'never') {
        if (expiration === 'custom') {
          if (!customExpirationDate) throw new Error('Debes seleccionar una fecha y hora.')
          expiresAt = new Date(customExpirationDate).getTime()
          if (expiresAt <= Date.now()) throw new Error('La fecha debe ser en el futuro.')
        } else {
          const hours = expiration === '1h' ? 1 : expiration === '24h' ? 24 : 168
          expiresAt = Date.now() + hours * 60 * 60 * 1000
        }
      }

      const linkId = generateId()
      const label = payload.type === 'single' ? payload.platform.name : `${payload.bundleName} (${payload.platforms.length} cuentas)`
      const currentUser = auth?.currentUser
      if (!currentUser?.uid) throw new Error('Debes estar autenticado para generar un enlace. Recarga la app e inicia sesión.')
      await setDoc(doc(db, 'links', linkId), {
        id: linkId,
        iv,
        encryptedPayload: ciphertext,
        createdAt: new Date().toISOString(),
        expiresAt,
        burnAfterRead,
        burned: false,
        payloadType: payload.type,
        platformName: label,
        senderUid: currentUser.uid,
        viewsCount: 0,
        viewedDevices: []
      })

      const base = window.location.href.split('#')[0]
      const url = `${base}#/link/${linkId}?key=${base64Key}`
      setGeneratedLink(url)
      
      try {
        const localKeysStr = localStorage.getItem('contras_magic_keys') || '{}'
        const localKeys = JSON.parse(localKeysStr)
        localKeys[linkId] = base64Key
        localStorage.setItem('contras_magic_keys', JSON.stringify(localKeys))
      } catch (e) {
        console.warn('Could not save magic key locally', e)
      }

      setLinkStatus('success')
    } catch (error: any) {
      console.error('Error generating link:', error)
      setLinkStatus('error')
      setLinkErrorMessage(error.message || 'Error desconocido al intentar generar el enlace.')
    }
  }

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(generatedLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      showToast('No se pudo copiar. Selecciona el texto manualmente.', 'warning')
    }
  }

  const label = payloadLabel(payload)
  const isBundle = payload.type === 'bundle'

  return (
    <BottomSheet isOpen={true} onClose={onClose} title={isBundle ? 'Compartir Identidad' : 'Compartir Plataforma'} className="max-w-md mx-auto sm:mb-8 sm:rounded-3xl h-[85vh]">
      <div className="flex flex-col h-full">
        <p className="text-xs text-text-tertiary truncate max-w-[260px] px-6 pb-2 -mt-2">
          {isBundle
            ? <><span className="font-semibold text-text-secondary">{label}</span></>
            : <>Envía <b>{label}</b> de forma encriptada.</>
          }
        </p>

        {/* Tabs */}
        <div className="flex border-b border-black/5 bg-slate-50/50">
          <button
            type="button"
            onClick={() => setMode('link')}
            className={`flex-1 py-3 text-sm font-bold border-b-2 transition-colors flex items-center justify-center gap-1.5 ${mode === 'link' ? 'border-indigo-500 text-indigo-700' : 'border-transparent text-text-tertiary hover:text-text-secondary'}`}
          >
            Enlace Mágico
          </button>
          <button
            type="button"
            onClick={() => setMode('p2p')}
            className={`flex-1 py-3 text-sm font-bold border-b-2 transition-colors ${mode === 'p2p' ? 'border-text-primary text-text-primary' : 'border-transparent text-text-tertiary hover:text-text-secondary'}`}
          >
            Usuario Contras
          </button>
        </div>

        {/* Bundle badge */}
        {isBundle && payload.type === 'bundle' && (
          <div className="mx-6 mt-4 p-4 bg-indigo-50 border border-indigo-100 rounded-xl flex flex-col gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 bg-indigo-100 rounded-lg flex items-center justify-center text-indigo-600 shrink-0">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
              </div>
              <p className="text-xs text-indigo-800 font-medium leading-snug">
                Compartirás <strong>{payload.platforms.length - excludedPlatformIds.size} plataformas</strong> de <strong>{payload.bundleName}</strong>.
              </p>
            </div>
            
            <div className="mt-2 max-h-32 overflow-y-auto pr-2 space-y-1 custom-scrollbar">
              {payload.platforms.map(p => (
                <label key={p.id} className="flex items-center justify-between p-2 rounded-lg hover:bg-white/50 cursor-pointer transition-colors group">
                  <span className={`text-[11px] font-semibold truncate flex-1 ${excludedPlatformIds.has(p.id) ? 'text-indigo-400 line-through' : 'text-indigo-900'}`}>{p.name}</span>
                  <input 
                    type="checkbox"
                    checked={!excludedPlatformIds.has(p.id)}
                    onChange={(e) => {
                      setExcludedPlatformIds(prev => {
                        const next = new Set(prev)
                        if (e.target.checked) next.delete(p.id)
                        else next.add(p.id)
                        return next
                      })
                    }}
                    className="rounded text-indigo-600 focus:ring-indigo-600 ml-2"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Granular Sharing UI (Global) */}
        <div className="px-6 pt-5">
          <label className="block text-xs font-bold uppercase tracking-wider text-text-tertiary mb-2">
            ¿Qué información quieres incluir?
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-2.5 p-2.5 border border-black/5 rounded-xl bg-slate-50 opacity-60 cursor-not-allowed">
              <input type="checkbox" checked disabled className="rounded text-indigo-600 focus:ring-indigo-600 ml-1" />
              <span className="text-xs font-bold text-text-primary">Credenciales base</span>
            </label>
            <label className={`flex items-center gap-2.5 p-2.5 border rounded-xl cursor-pointer transition-colors ${includeTotp ? 'bg-indigo-50/50 border-indigo-100' : 'bg-white border-black/5 hover:border-black/15'}`}>
              <input type="checkbox" checked={includeTotp} onChange={e => setIncludeTotp(e.target.checked)} className="rounded text-indigo-600 focus:ring-indigo-600 ml-1" />
              <span className="text-xs font-semibold text-text-primary">TOTP (2FA)</span>
            </label>
            <label className={`flex items-center gap-2.5 p-2.5 border rounded-xl cursor-pointer transition-colors ${includeNotes ? 'bg-indigo-50/50 border-indigo-100' : 'bg-white border-black/5 hover:border-black/15'}`}>
              <input type="checkbox" checked={includeNotes} onChange={e => setIncludeNotes(e.target.checked)} className="rounded text-indigo-600 focus:ring-indigo-600 ml-1" />
              <span className="text-xs font-semibold text-text-primary">Notas Seguras</span>
            </label>
            <label className={`flex items-center gap-2.5 p-2.5 border rounded-xl cursor-pointer transition-colors ${includeCustomFields ? 'bg-indigo-50/50 border-indigo-100' : 'bg-white border-black/5 hover:border-black/15'}`}>
              <input type="checkbox" checked={includeCustomFields} onChange={e => setIncludeCustomFields(e.target.checked)} className="rounded text-indigo-600 focus:ring-indigo-600 ml-1" />
              <span className="text-xs font-semibold text-text-primary">Campos Personalizados Extras</span>
            </label>
          </div>
        </div>

        {/* LINK MODE */}
        {mode === 'link' && (
          <form onSubmit={handleLinkShare} className={`p-6 ${isBundle ? 'pt-4' : ''} bg-indigo-50/20`}>
            {linkStatus === 'success' ? (
              <div className="text-center py-2 animate-in slide-in-from-bottom-2">
                <div className="mx-auto w-12 h-12 bg-indigo-100 rounded-full flex items-center justify-center mb-4 text-indigo-600">
                  {expiration === 'burn' ? (
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 16.121A3 3 0 1012.015 11L11 14H9c0 .768.293 1.536.879 2.121z" />
                    </svg>
                  ) : (
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                    </svg>
                  )}
                </div>
                <h4 className="text-lg font-bold text-text-primary">¡Enlace Generado!</h4>
                <p className="mt-1 text-sm text-text-secondary">
                  {expiration === 'burn'
                    ? 'Este enlace se autodestruirá en cuanto el destinatario lo abra por primera vez. 🔥'
                    : 'Cualquiera con este enlace podrá ver la contraseña hasta que expire.'}
                </p>

                <div className="mt-4 flex flex-col gap-2">
                  <div className="w-full px-3 py-2 bg-white border border-indigo-100 rounded-lg text-[10px] font-mono text-text-secondary overflow-hidden flex flex-col items-center justify-center">
                    <span className="break-all select-all text-center leading-relaxed">
                      {generatedLink}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={copyToClipboard}
                    className={`w-full py-2.5 rounded-xl font-bold text-sm shadow-md transition-all ${copied ? 'bg-green-500 text-white' : 'bg-indigo-600 text-white hover:bg-indigo-700'}`}
                  >
                    {copied ? '✓ Enlace Copiado' : 'Copiar Enlace'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-sm text-text-secondary leading-relaxed">
                  Genera un enlace con la <b>llave de cifrado en la URL</b>. Ni siquiera nuestros servidores podrán ver las contraseñas.
                </p>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-tertiary mb-2">
                    Modo de expiración
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { value: '1h', label: '1 hora' },
                      { value: '24h', label: '24 horas' },
                      { value: '7d', label: '7 días' },
                      { value: 'custom', label: 'Personalizado' },
                      { value: 'never', label: 'Sin límite' },
                      { value: 'burn', label: '🔥 Un solo uso', full: true },
                    ] as Array<{ value: ExpirationType; label: string; full?: boolean }>).map(opt => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setExpiration(opt.value)}
                        className={`${opt.full ? 'col-span-2' : ''} py-2.5 px-3 rounded-xl text-sm font-semibold border-2 transition-all ${
                          expiration === opt.value
                            ? opt.value === 'burn'
                              ? 'border-orange-400 bg-orange-50 text-orange-700'
                              : 'border-indigo-500 bg-indigo-50 text-indigo-700'
                            : 'border-black/8 bg-white text-text-secondary hover:border-black/15'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {expiration === 'custom' && (
                    <div className="mt-2 animate-in slide-in-from-top-1">
                      <input
                        type="datetime-local"
                        className="mt-2 w-full rounded-xl border border-black/10 px-3 py-2 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
                        value={customExpirationDate}
                        onChange={(e) => setCustomExpirationDate(e.target.value)}
                        min={new Date().toISOString().slice(0, 16)}
                      />
                    </div>
                  )}
                  {expiration === 'burn' && (
                    <p className="mt-2 text-xs text-orange-600 font-medium">
                      El enlace se borrará automáticamente de nuestros servidores después de ser visto una vez.
                    </p>
                  )}

                  {/* Hide Password Toggle */}
                  <div className="rounded-xl border border-black/5 bg-slate-50 p-4 pt-3 mt-4">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <div className="flex h-5 items-center mt-0.5">
                        <input
                          type="checkbox"
                          checked={hidePassword}
                          onChange={(e) => setHidePassword(e.target.checked)}
                          className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-600"
                        />
                      </div>
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-text-primary">Solo permitir copiar contraseñas</span>
                        <span className="text-xs text-text-secondary mt-0.5">
                          Oculta el botón "Ver" para evitar que el receptor pueda leer la contraseña en texto claro en pantalla.
                        </span>
                      </div>
                    </label>
                  </div>
                </div>

                {linkStatus === 'error' && (
                  <div className="p-3 bg-red-50 text-red-700 text-xs font-medium rounded-xl border border-red-100">
                    {linkErrorMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={linkStatus === 'loading'}
                  className="w-full mt-2 flex items-center justify-center gap-2 py-3 bg-indigo-600 text-white rounded-xl font-bold transition-all disabled:opacity-50 active:scale-95 hover:-translate-y-0.5 hover:shadow-lg shadow-indigo-200"
                >
                  {linkStatus === 'loading' ? (
                    <span className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                      Generar Enlace Seguro
                    </>
                  )}
                </button>
              </div>
            )}
          </form>
        )}

        {/* P2P MODE */}
        {mode === 'p2p' && (
          <form onSubmit={handleP2PShare} className="p-6">
            {p2pStatus === 'success' ? (
              <div className="text-center py-6 animate-in slide-in-from-bottom-2">
                <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4 text-green-600">
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h4 className="text-xl font-bold text-text-primary">
                  {isBundle ? '¡Paquete Enviado!' : '¡Contraseña Compartida!'}
                </h4>
                <p className="mt-2 text-sm text-text-secondary">
                  Se ha enviado de forma encriptada a <b>{email}</b>. Deberá aceptarlo desde su Buzón.
                </p>
                <button type="button" onClick={onClose} className="mt-6 w-full py-3 bg-text-primary text-white rounded-xl font-bold transition-transform active:scale-95 hover:-translate-y-0.5 hover:shadow-lg">
                  Cerrar
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-tertiary mb-2">
                    Correo electrónico del destinatario
                  </label>
                  <input
                    type="email"
                    required
                    autoFocus
                    placeholder="ejemplo@correo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3 bg-surface-elevated border border-border rounded-xl outline-none focus:border-text-primary focus:ring-1 focus:ring-text-primary transition-all text-sm font-medium"
                  />
                  <p className="mt-2 text-xs text-text-tertiary">El destinatario debe tener una cuenta en Contras con sync en la nube.</p>
                </div>

                {p2pStatus === 'error' && (
                  <div className="p-3 bg-red-50 text-red-700 text-xs font-medium rounded-xl border border-red-100">
                    {p2pErrorMessage}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={p2pStatus === 'loading' || !email.includes('@')}
                  className="w-full mt-4 flex items-center justify-center gap-2 py-3 bg-text-primary text-white rounded-xl font-bold transition-all disabled:opacity-50 active:scale-95 hover:-translate-y-0.5 hover:shadow-lg"
                >
                  {p2pStatus === 'loading' ? (
                    <span className="w-5 h-5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                      </svg>
                      {isBundle ? 'Enviar Paquete Encriptado' : 'Enviar Encriptado'}
                    </>
                  )}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
    </BottomSheet>
  )
}
