import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useVault } from '../context/VaultContext'
import { useToast } from './ui/ToastProvider'
import { UnlockBrand } from './unlock/Brand'
import { CipherField } from './unlock/CipherField'
import { Deciphered } from './unlock/Deciphered'
import { SecretField } from './unlock/Field'
import { RecoveryKit } from './unlock/RecoveryKit'
import { SignIn } from './unlock/SignIn'
import './unlock/unlock.css'
import { getFriendlyErrorMessage } from '../utils/errors'
import { RECOVERY_PHRASE_WORD_COUNT, generateRecoveryPhrase, normalizeRecoveryPhrase } from '../utils/recovery'
import { secureRandomInt } from '../utils/random'
import { useOnboarding } from '../hooks/useOnboarding'
import { useRecovery } from '../hooks/useRecovery'

type OnboardingRecoveryStep = 'display' | 'verify'

function createSeedChallengeIndices(wordCount: number): number[] {
  const pool = Array.from({ length: wordCount }, (_, index) => index)
  const challengeCount = Math.min(4, Math.max(3, Math.floor(wordCount / 6)))

  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swapIndex = secureRandomInt(index + 1)
    ;[pool[index], pool[swapIndex]] = [pool[swapIndex], pool[index]]
  }

  return pool.slice(0, challengeCount).sort((a, b) => a - b)
}

export function UnlockScreen() {
  const {
    cloudUserEmail,
    cloudSyncStatus,
    cloudVaultExists,
    loginWithGoogleCloud,
    loginWithEmailAndPassword,
    registerWithEmailAndPassword,
    sendCloudPasswordResetEmail,
    logoutCloud,
    initializeNewVault,
    unlockOrRestoreVault,
    recoverVaultWithSeed,
    nukeAccount,
    biometricRegistered,
    unlockWithBiometricSensor,
    hardwareKeyAvailable,
    hardwareKeyRegistered,
    unlockWithHardwareKeySensor,
  } = useVault()

  const [masterPassword, setMasterPassword] = useState('')
  const [confirmMasterPassword, setConfirmMasterPassword] = useState('')
  const [recoveryPhrase, setRecoveryPhrase] = useState('')
  const [recoveryCopied, setRecoveryCopied] = useState(false)
  const [onboardingRecoveryStep, setOnboardingRecoveryStep] = useState<OnboardingRecoveryStep>('display')
  const [seedChallengeIndices, setSeedChallengeIndices] = useState<number[]>([])
  const [seedChallengeAnswers, setSeedChallengeAnswers] = useState<Record<number, string>>({})
  const [responsibilityChecks, setResponsibilityChecks] = useState({
    masterPassword: false,
    seedSaved: false,
    totalLoss: false,
  })
  const [showRecoveryFlow, setShowRecoveryFlow] = useState(false)
  const [recoveryInput, setRecoveryInput] = useState('')
  const [newMasterPassword, setNewMasterPassword] = useState('')
  const [confirmNewMasterPassword, setConfirmNewMasterPassword] = useState('')
  const [showNukeModal, setShowNukeModal] = useState(false)
  const [nukeConfirmation, setNukeConfirmation] = useState('')
  const { showToast } = useToast()
  const [showTerms, setShowTerms] = useState(false)
  const [showPrivacy, setShowPrivacy] = useState(false)
  const [isTypingSecret, setIsTypingSecret] = useState(false)
  const [loading, setLoading] = useState(false)
  const [biometricLoading, setBiometricLoading] = useState(false)
  const [biometricFailed, setBiometricFailed] = useState(false)
  const [hardwareKeyLoading, setHardwareKeyLoading] = useState(false)
  // Guard: solo lanzar biometría automáticamente una vez al montar la pantalla de desbloqueo
  const hasMountedBiometricRef = useRef(false)

  useEffect(() => {
    return () => {
      setMasterPassword('')
      setConfirmMasterPassword('')
      setRecoveryPhrase('')
      setSeedChallengeAnswers({})
      setRecoveryInput('')
      setNewMasterPassword('')
      setConfirmNewMasterPassword('')
      setNukeConfirmation('')
      
    }
  }, [])


  useEffect(() => {
    if (cloudVaultExists === false && !recoveryPhrase) {
      const phrase = generateRecoveryPhrase()
      const wordCount = phrase.split(' ').filter(Boolean).length
      setRecoveryPhrase(phrase)
      setSeedChallengeIndices(createSeedChallengeIndices(wordCount))
      setSeedChallengeAnswers({})
      setResponsibilityChecks({ masterPassword: false, seedSaved: false, totalLoss: false })
      setOnboardingRecoveryStep('display')
    }
  }, [cloudVaultExists, recoveryPhrase])


  useEffect(() => {
    if (cloudVaultExists !== false && biometricRegistered && !hasMountedBiometricRef.current) {
      hasMountedBiometricRef.current = true
      
      const isAndroid = /Android/i.test(navigator.userAgent);
      
      // En escritorio e iOS, llamar a WebAuthn automáticamente puede causar bucles
      // de renderizado con React StrictMode o colgar la promesa silenciosamente.
      // Por tanto, sólo lo lanzamos automáticamente en Android.
      if (isAndroid) {
        handleBiometricVaultUnlock()
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudVaultExists])

  const handleCopyRecoveryPhrase = async () => {
    await navigator.clipboard.writeText(recoveryPhrase)
    setRecoveryCopied(true)
  }

  const handleDownloadRecoveryPhrase = () => {
    const blob = new Blob(
      [
        `Contras - Kit de Recuperación de Emergencia\n\n${recoveryPhrase}\n\nSi olvidas tu Contraseña Maestra, esta es la UNICA forma de recuperar tus datos.`,
      ],
      { type: 'text/plain' },
    )
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'contras-emergency-kit.txt'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    setRecoveryCopied(true)
  }

  const handleGoogleAuth = () => {
    try {
      // Debe ser la primera operación que inicia trabajo asíncrono. No añadir
      // awaits, timers ni validaciones antes de esta llamada.
      const loginAttempt = loginWithGoogleCloud()
      
      setLoading(true)
      void loginAttempt
        .catch((caughtError) => {
          showToast(getFriendlyErrorMessage(caughtError, 'Error al conectar con Google.'), 'error')
        })
        .finally(() => setLoading(false))
    } catch (caughtError) {
      setLoading(false)
      showToast(getFriendlyErrorMessage(caughtError, 'Error al conectar con Google.'), 'error')
    }
  }

  const handleEmailAuth = async (mode: 'login' | 'register', emailInput: string, passwordInput: string) => {
    
    setLoading(true)
    try {
      if (mode === 'login') {
        await loginWithEmailAndPassword(emailInput, passwordInput)
      } else {
        await registerWithEmailAndPassword(emailInput, passwordInput)
      }
    } catch (caughtError) {
      showToast(getFriendlyErrorMessage(caughtError, mode === 'login' ? 'Error al iniciar sesión.' : 'Error al registrar la cuenta.'), 'error')
    } finally {
      setLoading(false)
    }
  }

  const handlePasswordReset = async (emailInput: string) => {
    
    setLoading(true)
    try {
      await sendCloudPasswordResetEmail(emailInput)
    } catch (caughtError) {
      showToast(getFriendlyErrorMessage(caughtError, 'Error al enviar el correo de restablecimiento de contraseña.'), 'error')
      throw caughtError
    } finally {
      setLoading(false)
    }
  }

  const handleBiometricVaultUnlock = async () => {
    
    setBiometricLoading(true)
    setBiometricFailed(false)
    try {
      await unlockWithBiometricSensor()
      setMasterPassword('')
      setConfirmMasterPassword('')
    } catch (caughtError) {
      const message = getFriendlyErrorMessage(caughtError, 'No se pudo completar la autenticación biométrica.')
      if (!message.toLowerCase().includes('cancel') && !message.toLowerCase().includes('timed out or was not allowed')) {
        showToast(message, 'error')
        setBiometricFailed(true)
      }
    } finally {
      setBiometricLoading(false)
    }
  }

  const handleHardwareKeyVaultUnlock = async () => {
    
    setHardwareKeyLoading(true)
    try {
      await unlockWithHardwareKeySensor()
      setMasterPassword('')
      setConfirmMasterPassword('')
    } catch (caughtError) {
      const message = getFriendlyErrorMessage(caughtError, 'No se pudo completar la autenticación con la llave física.')
      if (!message.toLowerCase().includes('cancel') && !message.toLowerCase().includes('timed out or was not allowed')) {
        showToast(message, 'error')
      }
    } finally {
      setHardwareKeyLoading(false)
    }
  }

  const handleVaultAction = async (event: FormEvent) => {
    event.preventDefault()
    

    if (!masterPassword) {
      showToast('Introduce tu Contraseña Maestra para continuar.', 'error')
      return
    }

    setLoading(true)
    try {
      if (cloudVaultExists === false) {
        if (masterPassword.length < 8) {
          showToast('La Contraseña Maestra debe tener al menos 8 caracteres.', 'error')
          return
        }
        if (masterPassword !== confirmMasterPassword) {
          showToast('Las Contraseñas Maestras no coinciden.', 'error')
          return
        }
        if (!canCreateVault) {
          showToast('Completa la verificación de la Frase Semilla y acepta las responsabilidades antes de crear la bóveda.', 'error')
          return
        }
        await initializeNewVault(masterPassword, normalizeRecoveryPhrase(recoveryPhrase))
      } else {
        await unlockOrRestoreVault(masterPassword)
      }
      setMasterPassword('')
      setConfirmMasterPassword('')
    } catch (caughtError) {
      showToast(getFriendlyErrorMessage(caughtError, 'No se pudo abrir la Bóveda Local.'))
      setMasterPassword('')
      setConfirmMasterPassword('')
    } finally {
      setLoading(false)
    }
  }

  const handleRecovery = async (event: FormEvent) => {
    event.preventDefault()
    

    if (!recoveryInput.trim()) {
      showToast('Introduce tu Frase Semilla de Recuperación.', 'error')
      return
    }
    if (newMasterPassword.length < 8) {
      showToast('La nueva Contraseña Maestra debe tener al menos 8 caracteres.', 'error')
      return
    }
    if (newMasterPassword !== confirmNewMasterPassword) {
      showToast('Las nuevas Contraseñas Maestras no coinciden.', 'error')
      return
    }

    setLoading(true)
    try {
      await recoverVaultWithSeed(normalizedRecoveryPhrase, newMasterPassword)
      setRecoveryInput('')
      setNewMasterPassword('')
      setConfirmNewMasterPassword('')
    } catch (caughtError) {
      showToast(getFriendlyErrorMessage(caughtError, 'No se pudo recuperar la bóveda.'))
    } finally {
      setLoading(false)
    }
  }

  const handleNukeAccount = async () => {
    
    setLoading(true)
    try {
      await nukeAccount()
      setShowNukeModal(false)
      setNukeConfirmation('')
      setMasterPassword('')
      setConfirmMasterPassword('')
      setRecoveryInput('')
      setNewMasterPassword('')
      setConfirmNewMasterPassword('')
    } catch (caughtError) {
      showToast(getFriendlyErrorMessage(caughtError, 'No se pudo destruir la cuenta.'))
    } finally {
      setLoading(false)
    }
  }

  const handleLogout = async () => {
    
    setLoading(true)
    try {
      await logoutCloud()
      setMasterPassword('')
      setConfirmMasterPassword('')
    } catch (caughtError) {
      showToast(getFriendlyErrorMessage(caughtError, 'Error al cambiar la cuenta de sincronización.'))
    } finally {
      setLoading(false)
    }
  }

  const isCloudLoading = cloudSyncStatus === 'syncing'
  const canUseBiometricUnlock = cloudVaultExists !== false && biometricRegistered
  const canUseHardwareKeyUnlock = cloudVaultExists !== false && hardwareKeyAvailable && hardwareKeyRegistered
  const { recoveryWords, canCreateVault } = useOnboarding({
    cloudVaultExists,
    masterPassword,
    confirmMasterPassword,
    recoveryPhrase,
    recoveryCopied,
    onboardingRecoveryStep,
    seedChallengeIndices,
    seedChallengeAnswers,
    responsibilityChecks,
  })
  const { normalizedRecoveryPhrase, canSubmitRecovery } = useRecovery({
    recoveryInput,
    newMasterPassword,
    confirmNewMasterPassword,
    loading,
  })

  return (
    <div className="unlock">
      <CipherField isCovered={isTypingSecret || masterPassword !== ''} isBusy={loading || isCloudLoading || biometricLoading || hardwareKeyLoading} />
      <UnlockBrand />
      <div className="unlock-scroll">
        <div className="unlock-window" />
        <div className="unlock-column">
        {cloudUserEmail === null ? (
          <SignIn
            title={<Deciphered text="Solo tú puedes leerlo." />}
            note="Contras cifra tus contraseñas aquí, en tu dispositivo. Ni nosotros sabemos lo que pone."
            isBusy={loading || isCloudLoading}
            onGoogle={handleGoogleAuth}
            onEmail={(mode, email, password) => void handleEmailAuth(mode, email, password)}
            onReset={handlePasswordReset}
            onSecret={setIsTypingSecret}
          >
            <p className="unlock-legal">
              Al entrar aceptas los{' '}
              <button type="button" onClick={() => setShowTerms(true)}>
                términos
              </button>{' '}
              y la{' '}
              <button type="button" onClick={() => setShowPrivacy(true)}>
                privacidad
              </button>
              .
            </p>
          </SignIn>
        ) : (
          <div className="unlock-step" data-mode={cloudVaultExists === false || showRecoveryFlow ? 'long' : 'vault'}>
            {cloudVaultExists === null ? (
              <p className="unlock-note">Buscando tu bóveda…</p>
            ) : showRecoveryFlow ? (
              <form onSubmit={handleRecovery} className="unlock-form is-long">
                <button type="button" className="unlock-back" onClick={() => setShowRecoveryFlow(false)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                  Volver
                </button>
                <h1 className="unlock-title is-short">Recupera tu bóveda</h1>
                <p className="unlock-note">Pega las {RECOVERY_PHRASE_WORD_COUNT} palabras que guardaste al crearla y elige otra contraseña maestra.</p>
                <textarea
                  value={recoveryInput}
                  onChange={(event) => setRecoveryInput(event.target.value)}
                  placeholder={`Tus ${RECOVERY_PHRASE_WORD_COUNT} palabras, en orden`}
                  aria-label="Frase de recuperación"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="unlock-phrase"
                />
                <SecretField label="Contraseña maestra nueva" value={newMasterPassword} onValue={setNewMasterPassword} autoComplete="new-password" required />
                <SecretField label="Otra vez, para comprobarla" value={confirmNewMasterPassword} onValue={setConfirmNewMasterPassword} autoComplete="new-password" required />
                <button type="submit" disabled={!canSubmitRecovery} className="unlock-main">
                  {loading ? 'Recuperando…' : 'Recuperar mi bóveda'}
                </button>
                <button type="button" className="unlock-link is-danger" onClick={() => setShowNukeModal(true)}>
                  Tampoco tengo la frase
                </button>
              </form>
            ) : (
              <form onSubmit={handleVaultAction} className={`unlock-form ${cloudVaultExists === false ? 'is-long' : ''}`}>
                <h1 className="unlock-title is-short">{cloudVaultExists === false ? 'Crea tu bóveda' : 'Abre tu bóveda'}</h1>
                <p className="unlock-note">
                  {cloudVaultExists === false ? (
                    <>
                      Elige una <strong>contraseña maestra</strong>. No es la de tu correo: solo la sabes tú, y si la pierdes no podemos recuperarla.
                    </>
                  ) : (
                    <>
                      Con tu <strong>contraseña maestra</strong>. No sale de este dispositivo, así que nadie puede recuperarla por ti.
                    </>
                  )}
                </p>
                {canUseBiometricUnlock && (
                  <button type="button" className="unlock-main" onClick={handleBiometricVaultUnlock} disabled={loading || biometricLoading}>
                    {biometricLoading ? 'Mírame…' : biometricFailed ? 'Probar otra vez con la cara o la huella' : 'Abrir con la cara o la huella'}
                  </button>
                )}
                {canUseHardwareKeyUnlock && (
                  <button type="button" className="unlock-other" onClick={handleHardwareKeyVaultUnlock} disabled={loading || hardwareKeyLoading}>
                    {hardwareKeyLoading ? 'Acerca la llave…' : 'Abrir con la llave de seguridad'}
                  </button>
                )}
                <SecretField label="Contraseña maestra" value={masterPassword} onValue={setMasterPassword} autoComplete={cloudVaultExists === false ? 'new-password' : 'current-password'} required />
                {cloudVaultExists === false && (
                  <SecretField label="Otra vez, para comprobarla" value={confirmMasterPassword} onValue={setConfirmMasterPassword} autoComplete="new-password" required />
                )}
                {cloudVaultExists === false && recoveryPhrase && (
                  <RecoveryKit
                    words={recoveryWords}
                    isSaved={recoveryCopied}
                    isChecking={onboardingRecoveryStep === 'verify'}
                    asked={seedChallengeIndices}
                    answers={seedChallengeAnswers}
                    promises={responsibilityChecks}
                    onCopy={() => void handleCopyRecoveryPhrase()}
                    onDownload={handleDownloadRecoveryPhrase}
                    onChecking={(isChecking) => setOnboardingRecoveryStep(isChecking ? 'verify' : 'display')}
                    onAnswer={(index, word) => setSeedChallengeAnswers((answers) => ({ ...answers, [index]: word }))}
                    onPromise={(key, isMade) => setResponsibilityChecks((checks) => ({ ...checks, [key]: isMade }))}
                  />
                )}
                <button
                  type="submit"
                  className={canUseBiometricUnlock ? 'unlock-other' : 'unlock-main'}
                  disabled={loading || !masterPassword || (cloudVaultExists === false && !canCreateVault)}
                >
                  {loading ? (cloudVaultExists === false ? 'Preparando tu bóveda…' : 'Abriendo…') : cloudVaultExists === false ? 'Crear mi bóveda' : 'Abrir'}
                </button>
                {cloudVaultExists !== false && (
                  <button type="button" className="unlock-link" onClick={() => setShowRecoveryFlow(true)}>
                    He olvidado la contraseña maestra
                  </button>
                )}
              </form>
            )}

            <p className="unlock-aside is-account">
              {cloudUserEmail}{' '}
              <button type="button" className="unlock-link" onClick={handleLogout} disabled={loading || isCloudLoading}>
                Cambiar de cuenta
              </button>
            </p>
          </div>
        )}
        </div>
      </div>
      {showNukeModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-red-950/35 p-4 backdrop-blur-md animate-vault-morph">
          <div className="w-full max-w-md rounded-3xl border border-red-200 dark:border-red-700/50 bg-white/95 dark:bg-surface-elevated p-6 text-left shadow-[0_30px_100px_rgba(127,29,29,0.28)]">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-700">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M4.93 19.07h14.14c1.54 0 2.5-1.67 1.73-3L13.73 3.93c-.77-1.33-2.69-1.33-3.46 0L3.2 16.07c-.77 1.33.19 3 1.73 3z" />
              </svg>
            </div>
            <h2 className="text-lg font-bold tracking-tight text-red-950">Danger Zone: reset irreversible</h2>
            <p className="mt-3 text-sm leading-relaxed text-red-900">
              Si has perdido tanto la Contraseña Maestra como la Frase Semilla, tus datos son matemáticamente irrecuperables. Esta acción elimina la bóveda cifrada y empieza desde cero. No hay soporte, backend ni administrador que pueda revertirlo.
            </p>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-[0.14em] text-red-700">
                Escribe DESTRUIR para confirmar
              </span>
              <input
                value={nukeConfirmation}
                onChange={(event) => setNukeConfirmation(event.target.value)}
                className="w-full rounded-xl border border-red-200 bg-red-50/60 px-3 py-2.5 text-base font-semibold text-red-950 outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-200"
                autoComplete="off"
              />
            </label>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowNukeModal(false)
                  setNukeConfirmation('')
                }}
                disabled={loading}
                className="min-h-11 rounded-xl bg-surface-hover px-4 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-surface-active disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleNukeAccount}
                disabled={loading || nukeConfirmation !== 'DESTRUIR'}
                className="min-h-11 rounded-xl bg-red-600 px-4 py-3 text-sm font-bold text-white shadow-sm shadow-red-700/20 transition-all hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-40 active:scale-[0.98]"
              >
                {loading ? 'Destruyendo...' : 'Destruir todo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showTerms && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-md animate-in fade-in zoom-in-95 duration-200">
          <div className="w-full max-w-lg max-h-[85vh] overflow-hidden rounded-3xl border border-white/50 dark:border-white/10 bg-white dark:bg-surface-elevated p-0 shadow-2xl flex flex-col">
            <div className="p-6 border-b border-black/5 flex-shrink-0">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">Términos de Servicio</h2>
            </div>
            <div className="p-6 overflow-y-auto text-sm text-slate-600 space-y-4">
              <p>Última actualización: 1 de Julio de 2026</p>
              <h3 className="font-bold text-slate-800">1. Naturaleza del servicio</h3>
              <p>Contras es un gestor de contraseñas de conocimiento cero. Todos los datos sensibles (contraseñas, notas) se cifran y descifran localmente en el dispositivo del usuario utilizando una Contraseña Maestra que nunca se envía a nuestros servidores.</p>
              <h3 className="font-bold text-slate-800">2. Responsabilidad del Usuario</h3>
              <p>Dado que no tenemos acceso a la Contraseña Maestra ni a los datos descifrados, es responsabilidad absoluta del usuario recordar o guardar de forma segura su Contraseña Maestra y/o Frase de Recuperación. La pérdida de ambos resultará en la pérdida irreversible de los datos.</p>
              <h3 className="font-bold text-slate-800">3. Limitación de Responsabilidad</h3>
              <p>El servicio se proporciona "tal cual". Contras no será responsable por la pérdida de datos, accesos no autorizados debidos a dispositivos comprometidos, u otros daños indirectos derivados del uso de la aplicación.</p>
            </div>
            <div className="p-4 border-t border-black/5 dark:border-white/5 bg-slate-50 dark:bg-slate-900 flex-shrink-0 flex justify-end">
              <button type="button" onClick={() => setShowTerms(false)} className="rounded-xl bg-slate-800 dark:bg-white dark:text-black px-6 py-2.5 text-sm font-semibold text-white transition-all hover:bg-slate-700 dark:hover:bg-slate-200 active:scale-95">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {showPrivacy && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-md animate-in fade-in zoom-in-95 duration-200">
          <div className="w-full max-w-lg max-h-[85vh] overflow-hidden rounded-3xl border border-white/50 dark:border-white/10 bg-white dark:bg-surface-elevated p-0 shadow-2xl flex flex-col">
            <div className="p-6 border-b border-black/5 flex-shrink-0">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">Política de Privacidad</h2>
            </div>
            <div className="p-6 overflow-y-auto text-sm text-slate-600 space-y-4">
              <p>Última actualización: 1 de Julio de 2026</p>
              <h3 className="font-bold text-slate-800">Cifrado de Conocimiento Cero (Zero-Knowledge)</h3>
              <p>Contras está diseñado bajo el principio de "Conocimiento Cero". Esto significa que cualquier dato sensible (contraseñas, secretos, notas privadas) se cifra localmente en tu dispositivo antes de enviarse a la nube. Nadie, ni siquiera los administradores de Contras, Google (nuestro proveedor de nube) o cualquier tercero, puede descifrar o leer tus datos sin tu Contraseña Maestra.</p>
              <h3 className="font-bold text-slate-800">Datos que recopilamos (Nube)</h3>
              <ul className="list-disc pl-5 space-y-1">
                <li>Dirección de correo electrónico (si usas la sincronización en la nube o inicias sesión con Google/Email).</li>
                <li>Tu bóveda cifrada, como un bloque opaco de datos (`encrypted_vault_blob`).</li>
                <li>Metadatos básicos de sincronización (timestamp, contador de plataformas públicas).</li>
              </ul>
              <h3 className="font-bold text-slate-800">Uso de Cookies y Almacenamiento Local</h3>
              <p>Contras utiliza `localStorage` y APIs nativas del navegador (como WebAuthn) para guardar la configuración (ej. modo de ordenación), los datos locales y las llaves biométricas. No usamos cookies de rastreo de terceros (tracking cookies).</p>
            </div>
            <div className="p-4 border-t border-black/5 dark:border-white/5 bg-slate-50 dark:bg-slate-900 flex-shrink-0 flex justify-end">
              <button type="button" onClick={() => setShowPrivacy(false)} className="rounded-xl bg-slate-800 dark:bg-white dark:text-black px-6 py-2.5 text-sm font-semibold text-white transition-all hover:bg-slate-700 dark:hover:bg-slate-200 active:scale-95">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

