import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { HelenLinkSettings } from '../../../src/components/Helen'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useVault } from '../../../src/context/VaultContext'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { buildAgentVaultJson, buildPlaintextCsv, buildPlaintextJson, downloadPlaintextFile, downloadPlaintextZip } from '../../../src/utils/exportVault'
import { evaluatePassword } from '../../../src/utils/security'
import { AreaField, Chips, SecretField, TextField } from '../forms/fields'
import { makeBackup, restoreBackup } from '../../../src/core/files/backup'
import { downloadBlob } from '../ui/download'
import { rekeyOldFiles } from '../../../src/core/files/rekey'
import { useFileAccess } from '../../../src/core/files/useFiles'
import type { TravelMode } from '../hooks/useTravelMode'

export const TASKS = {
  travel: { title: 'Modo viaje' },
  face: { title: 'Cara o huella' },
  key: { title: 'Llave física' },
  password: { title: 'Contraseña maestra' },
  backup: { title: 'Copia cifrada' },
  restore: { title: 'Recuperar una copia' },
  export: { title: 'Exportar sin cifrar' },
  helen: { title: 'Conectar con Helen' },
}
export type TaskName = keyof typeof TASKS

const today = () => new Date().toISOString().slice(0, 10)

/** Cada ajuste que pide la contraseña maestra. */
export function Task({ name, travel, onDone }: { name: TaskName; travel: TravelMode; onDone: () => void }) {
  const vault = useVault()
  const latest = useRef(vault)
  latest.current = vault
  const access = useFileAccess()
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [phrase, setPhrase] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [format, setFormat] = useState<'csv' | 'json' | 'zip' | 'agent'>('csv')

  if (name === 'helen')
    return (
      <div className="c2-legacy is-plain">
        <HelenLinkSettings />
      </div>
    )

  const verify = async (password: string) => {
    if (!(await vault.verifyCurrentMasterPassword(password))) throw new Error('Esa no es la contraseña maestra.')
  }

  if (name === 'travel' && !travel.isOn) {
    return (
      <Ask
        text="Lo que marcaste como «Ocultar en modo viaje» desaparece de la cartera hasta que vuelvas a poner la contraseña maestra. Para fronteras, o para dejarle el móvil a alguien."
        action="Ponerlo"
        done="Modo viaje puesto."
        isFree
        run={async () => travel.start()}
        onDone={onDone}
      />
    )
  }
  if (name === 'travel') {
    return <Ask text="Para volver a ver lo que está oculto, confirma que eres tú." action="Quitarlo" done="Modo viaje quitado." run={async (password) => verify(password).then(travel.stop)} onDone={onDone} />
  }

  if (name === 'face' || name === 'key') {
    const isFace = name === 'face'
    const what = isFace ? 'la cara o la huella' : 'la llave física'
    if (isFace ? vault.biometricRegistered : vault.hardwareKeyRegistered)
      return (
        <Ask
          text={`Ahora se abre también con ${what}. Si lo quitas, solo con la contraseña maestra.`}
          action="Quitar"
          done="Quitado."
          isFree
          run={isFace ? vault.disableBiometricUnlock : vault.disableHardwareKeyUnlock}
          onDone={onDone}
        />
      )
    return (
      <Ask
        text={`Abre la cartera con ${what} en vez de escribir la contraseña maestra cada vez. La contraseña sigue valiendo.`}
        action="Activar"
        done="Activado."
        run={isFace ? vault.registerBiometricUnlock : vault.registerHardwareKeyUnlock}
        onDone={onDone}
      />
    )
  }

  if (name === 'password') {
    const { isWeak, reasons } = evaluatePassword(next)
    return (
      <Ask
        label="Contraseña maestra de ahora"
        text="Se vuelve a cifrar todo con la nueva. En los demás dispositivos tendrás que entrar con ella."
        action="Cambiarla"
        done="Contraseña maestra cambiada."
        isReady={next.length >= 8 && next === again && Boolean(phrase.trim())}
        run={async (password) => {
          await verify(password)
          // Los archivos antiguos se cifraron con la contraseña de ahora: antes hay que darles llave propia.
          await rekeyOldFiles(vault, access)
          await vault.changeCurrentMasterPassword(password, next, phrase.trim())
        }}
        onDone={onDone}
      >
        <SecretField label="Nueva" value={next} onChange={setNext} note={next && (next.length < 8 ? 'Al menos 8 caracteres.' : isWeak ? `Débil: ${reasons[0]?.toLowerCase()}.` : undefined)} />
        <SecretField label="Otra vez" value={again} onChange={setAgain} note={again && again !== next ? 'No coinciden.' : undefined} />
        <AreaField label="Tu frase de recuperación" value={phrase} onChange={setPhrase} placeholder="Las 18 palabras que guardaste al crear la cartera" rows={3} isCode />
      </Ask>
    )
  }

  if (name === 'backup') {
    return (
      <Ask
        text="Se descarga un archivo cifrado con todo: tus cuentas, tus cosas, también las que están solo en este dispositivo, y las fotos y archivos. Para abrirlo hará falta la contraseña maestra de ahora."
        action="Descargar la copia"
        done="Copia descargada."
        run={async (password) => {
          await verify(password)
          const { blob, missing } = await makeBackup(vault, access, password)
          downloadBlob(blob, `contras_copia_${today()}.json`)
          if (missing > 0) return `Copia descargada, pero ${missing === 1 ? 'un archivo no va' : `${missing} archivos no van`} dentro: no ${missing === 1 ? 'está' : 'están'} en este dispositivo.`
        }}
        onDone={onDone}
      />
    )
  }

  if (name === 'restore') {
    return (
      <Ask
        label="Contraseña maestra que tenía la copia"
        text="Lo que hay ahora en la cartera se cambia por lo que hay en la copia. Lo que tengas solo en este dispositivo y no esté en ella se queda."
        action="Recuperar"
        done="Copia recuperada."
        isReady={file !== null}
        run={async (password) => restoreBackup(() => latest.current, await file!.text(), password)}
        onDone={onDone}
      >
        <label className="c2-pick">
          <input type="file" accept="application/json,.json" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          {file ? file.name : 'Elegir el archivo de la copia'}
        </label>
      </Ask>
    )
  }

  return (
    <Ask
      text="Quien tenga este archivo lee todas tus contraseñas. Úsalo solo para pasarte a otra app y bórralo después."
      action="Descargar sin cifrar"
      done="Archivo descargado. Bórralo en cuanto acabes."
      run={async (password) => {
        await verify(password)
        const { identities, localItems } = vault
        if (format === 'csv') downloadPlaintextFile(buildPlaintextCsv(identities), `contras_${today()}.csv`, 'text/csv;charset=utf-8')
        else if (format === 'json') downloadPlaintextFile(buildPlaintextJson(identities, localItems), `contras_${today()}.json`, 'application/json')
        else if (format === 'zip') await downloadPlaintextZip(identities, localItems)
        else downloadPlaintextFile(JSON.stringify(buildAgentVaultJson(identities), null, 2), 'agent-credentials.json', 'application/json')
      }}
      onDone={onDone}
    >
      <Chips
        label="Formato"
        options={[
          { value: 'csv', label: 'CSV' },
          { value: 'json', label: 'JSON' },
          { value: 'zip', label: 'ZIP' },
          { value: 'agent', label: 'Claves para agentes' },
        ]}
        isOn={(value) => format === value}
        onPress={setFormat}
      />
    </Ask>
  )
}

interface AskProps {
  text: string
  action: string
  done: string
  label?: string
  /** No hace falta la contraseña maestra. */
  isFree?: boolean
  isReady?: boolean
  /** Si devuelve un texto, se dice ese en vez de `done`. */
  run: (password: string) => Promise<unknown>
  onDone: () => void
  children?: ReactNode
}

function Ask({ text, action, done, label = 'Contraseña maestra', isFree, isReady = true, run, onDone, children }: AskProps) {
  const { showToast } = useToast()
  const [password, setPassword] = useState('')
  const [isBusy, setIsBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setIsBusy(true)
    await new Promise((resolve) => window.setTimeout(resolve, 40))
    try {
      const said = await run(password)
      showToast(typeof said === 'string' ? said : done, 'success')
      onDone()
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo. Prueba otra vez.'), 'error')
      setIsBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <p className="c2-text">{text}</p>
      {children}
      {!isFree && <TextField label={label} type="password" value={password} onChange={setPassword} />}
      <div className="c2-buttons">
        <button type="submit" className="c2-main" disabled={isBusy || !isReady || (!isFree && !password)}>
          {isBusy ? 'Un momento…' : action}
        </button>
      </div>
    </form>
  )
}
