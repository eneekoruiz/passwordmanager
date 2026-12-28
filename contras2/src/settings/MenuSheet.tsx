import { useState, type ReactNode } from 'react'
import { useToast } from '../../../src/components/ui/ToastProvider'
import { useTheme, type ThemeMode } from '../../../src/context/ThemeContext'
import { useVault } from '../../../src/context/VaultContext'
import { getFriendlyErrorMessage } from '../../../src/utils/errors'
import { Chips, SelectField, Toggle } from '../forms/fields'
import type { Cloud } from '../hooks/useCloudSync'
import { hasMotion, isMotionOn, turnMotion } from '../hooks/motion'
import type { TravelMode } from '../hooks/useTravelMode'
import { Sheet } from '../ui/Sheet'
import { AlertIcon, BackIcon, CheckIcon, ChevronIcon, CloudIcon, CloudOffIcon, DownloadIcon, FaceIcon, InboxIcon, KeyIcon, LockIcon, PasteIcon, PlaneIcon, RenewIcon, SearchIcon, ShieldIcon, UploadIcon } from '../ui/icons'
import { TASKS, Task, type TaskName } from './Task'

interface MenuSheetProps {
  cloud: Cloud
  travel: TravelMode
  counts: { change: number; check: number }
  onClose: () => void
  onReview: (target: 'change' | 'check') => void
  onInbox: () => void
  onImport: () => void
  onReconcile: () => void
  onAutopilot: () => void
  onReceived: () => void
}

const LOCK_AFTER = [
  { value: '1', label: '1 minuto' },
  { value: '5', label: '5 minutos' },
  { value: '15', label: '15 minutos' },
  { value: '30', label: '30 minutos' },
  { value: '0', label: 'Nunca' },
]

/** Un ajuste de los que comparte con la v1. */
function useStored(key: string, fallback: string): [string, (value: string) => void] {
  const [value, setValue] = useState(() => window.localStorage.getItem(key) ?? fallback)
  return [
    value,
    (next) => {
      window.localStorage.setItem(key, next)
      setValue(next)
    },
  ]
}

export default function MenuSheet({ cloud, travel, counts, onClose, onReview, onInbox, onImport, onReconcile, onAutopilot, onReceived }: MenuSheetProps) {
  const vault = useVault()
  const { theme, setTheme } = useTheme()
  const { showToast } = useToast()
  const [task, setTask] = useState<TaskName | null>(null)
  const [lockAfter, setLockAfter] = useStored('contras.autoLockTimeout', '5')
  const [blurLock, setBlurLock] = useStored('contras.blurLock', 'false')
  const [askFirst, setAskFirst] = useStored('contras.requireSecretAuth', 'true')
  const [isLocking, setIsLocking] = useState(false)
  const [hasLight, setHasLight] = useState(isMotionOn)

  if (task) {
    return (
      <Sheet
        title={TASKS[task].title}
        onClose={onClose}
        lead={
          <button type="button" className="c2-round is-small" onClick={() => setTask(null)} aria-label="Volver">
            <BackIcon />
          </button>
        }
      >
        <Task name={task} travel={travel} onDone={() => setTask(null)} />
      </Sheet>
    )
  }

  const scan = async () => {
    try {
      await vault.runExposedPasswordsScan()
      showToast('Revisadas todas las contraseñas.', 'success')
    } catch (error) {
      showToast(getFriendlyErrorMessage(error, 'No se pudo mirar. Comprueba la conexión.'), 'error')
    }
  }

  const isFine = cloud.state === 'fine'
  return (
    <Sheet title="Tu cartera" onClose={onClose}>
      <div className={`c2-cloud is-${cloud.state}`}>
        {vault.cloudUserEmail ? <CloudIcon /> : <CloudOffIcon />}
        <p>
          <strong>{vault.cloudUserEmail ?? 'Sin nube'}</strong>
          <span>{cloud.status || 'Todo al día'}</span>
        </p>
        <button type="button" className="c2-pill" onClick={() => void cloud.sync()} disabled={cloud.state === 'busy'}>
          {isFine ? <CheckIcon /> : <RenewIcon />}
          Sincronizar
        </button>
      </div>

      <Group title="Revisar">
        <Line icon={<AlertIcon />} label="Contraseñas por cambiar" detail={counts.change || 'Ninguna'} onSelect={() => onReview('change')} />
        <Line icon={<ShieldIcon />} label="Por comprobar" detail={counts.check || 'Ninguna'} onSelect={() => onReview('check')} />
        <Line icon={<ShieldIcon />} label="Autopilot y cuentas huérfanas" onSelect={onAutopilot} />
        <Line
          icon={<SearchIcon />}
          label="Buscar en filtraciones"
          detail={vault.isScanningExposed ? `${vault.exposedScanProgress} de ${vault.exposedScanTotal}` : ''}
          onSelect={() => void scan()}
          isDisabled={vault.isScanningExposed}
        />
      </Group>

      <Group title="Compartido">
        <Line icon={<InboxIcon />} label="Enlaces que has mandado" onSelect={onInbox} />
        <Line icon={<InboxIcon />} label="Lo que te han mandado" onSelect={onReceived} />
      </Group>

      <Group title="Privacidad">
        <Line icon={<PlaneIcon />} label="Modo viaje" detail={travel.isOn ? 'Puesto' : 'Quitado'} onSelect={() => setTask('travel')} />
        {vault.biometricAvailable && <Line icon={<FaceIcon />} label="Cara o huella" detail={vault.biometricRegistered ? 'Puesta' : 'Quitada'} onSelect={() => setTask('face')} />}
        {vault.hardwareKeyAvailable && <Line icon={<KeyIcon />} label="Llave física" detail={vault.hardwareKeyRegistered ? 'Puesta' : 'Quitada'} onSelect={() => setTask('key')} />}
        <Line icon={<LockIcon />} label="Cambiar la contraseña maestra" onSelect={() => setTask('password')} />
        <Toggle label="Confirmar antes de ver secretos" isOn={askFirst !== 'false'} onChange={(isOn) => setAskFirst(String(isOn))} />
        <Toggle label="Bloquear al salir de la app" isOn={blurLock === 'true'} onChange={(isOn) => setBlurLock(String(isOn))} />
        <SelectField
          label="Bloquear sola a los"
          value={lockAfter}
          onChange={(value) => {
            setLockAfter(value)
            window.dispatchEvent(new Event('contras:auto-lock-changed'))
          }}
          options={LOCK_AFTER.some((option) => option.value === lockAfter) ? LOCK_AFTER : [...LOCK_AFTER, { value: lockAfter, label: `${lockAfter} minutos` }]}
        />
      </Group>

      <Group title="Tus datos">
        <Line icon={<PasteIcon />} label="Traer cuentas de otro sitio" onSelect={onImport} />
        <Line icon={<SearchIcon />} label="Comparar con Apple y Google" onSelect={onReconcile} />
        <Line icon={<DownloadIcon />} label="Guardar una copia cifrada" onSelect={() => setTask('backup')} />
        <Line icon={<UploadIcon />} label="Recuperar una copia" onSelect={() => setTask('restore')} />
        <Line icon={<AlertIcon />} label="Exportar sin cifrar" onSelect={() => setTask('export')} />
        <Line icon={<CloudIcon />} label="Conectar con Helen" onSelect={() => setTask('helen')} />
      </Group>

      <Chips<ThemeMode>
        label="Aspecto"
        options={[
          { value: 'system', label: 'Como el móvil' },
          { value: 'light', label: 'Claro' },
          { value: 'dark', label: 'Oscuro' },
        ]}
        isOn={(value) => theme === value}
        onPress={setTheme}
      />
      {hasMotion() && (
        <Toggle
          label="Las tarjetas brillan al mover el móvil"
          isOn={hasLight}
          onChange={async (isOn) => {
            if (await turnMotion(isOn)) setHasLight(isOn)
            else showToast('Falta el permiso de movimiento. Se da en los ajustes del navegador.', 'error')
          }}
        />
      )}

      {isLocking ? (
        <div className="c2-ask">
          <p>Hay cambios sin subir. Siguen en este dispositivo, pero no los verás en los demás hasta que vuelvas a entrar.</p>
          <button type="button" onClick={vault.logoutProfile}>
            Bloquear igualmente
          </button>
          <button type="button" onClick={() => setIsLocking(false)}>
            Ahora no
          </button>
        </div>
      ) : (
        <button type="button" className="c2-main" onClick={() => (vault.hasUnsyncedChanges ? setIsLocking(true) : vault.logoutProfile())}>
          <LockIcon />
          Bloquear la cartera
        </button>
      )}
    </Sheet>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="c2-group">
      <h3>{title}</h3>
      {children}
    </section>
  )
}

function Line({ icon, label, detail, onSelect, isDisabled }: { icon: ReactNode; label: string; detail?: ReactNode; onSelect: () => void; isDisabled?: boolean }) {
  return (
    <button type="button" className="c2-line" onClick={onSelect} disabled={isDisabled}>
      {icon}
      <span>{label}</span>
      {detail !== undefined && detail !== '' && <small>{detail}</small>}
      <ChevronIcon />
    </button>
  )
}
