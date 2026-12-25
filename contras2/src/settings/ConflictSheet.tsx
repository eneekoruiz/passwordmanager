import { useState } from 'react'
import type { SyncDiffResult, VaultDiffItem } from '../../../src/types'
import { Chips } from '../forms/fields'
import { Sheet } from '../ui/Sheet'

type Choice = 'local' | 'cloud' | 'local_only'
const time = (value?: string) => (value ? Date.parse(value) || 0 : 0)
const isLocalNewer = (item: VaultDiffItem) => time(item.localUpdatedAt) >= time(item.cloudUpdatedAt)
const when = (value?: string) => (time(value) ? new Date(time(value)).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'sin fecha')

interface ConflictSheetProps {
  changes: SyncDiffResult
  isBusy: boolean
  onApply: (choices: Record<string, Choice>) => void
  onClose: () => void
}

/** Lo mismo cambiado en dos aparatos: se elige cosa por cosa con cuál se queda. */
export default function ConflictSheet({ changes, isBusy, onApply, onClose }: ConflictSheetProps) {
  const both = changes.diffs.filter(({ status }) => status === 'conflict')
  // `deleted` en la v1 es lo que está aquí y no en la nube.
  const here = changes.diffs.filter(({ status }) => status === 'deleted')
  const coming = changes.diffs.filter(({ status }) => status === 'added')
  const [choices, setChoices] = useState<Record<string, Choice>>(() =>
    Object.fromEntries([...both.map((item) => [item.id, isLocalNewer(item) ? 'local' : 'cloud'] as const), ...here.map((item) => [item.id, 'local'] as const)]),
  )
  const choose = (id: string, choice: Choice) => setChoices((all) => ({ ...all, [id]: choice }))

  return (
    <Sheet title="Hay cambios de otro aparato" onClose={onClose}>
      {coming.length > 0 && (
        <p className="c2-text">
          {coming.length === 1 ? 'Se va a bajar una cosa nueva' : `Se van a bajar ${coming.length} cosas nuevas`}: {coming.slice(0, 5).map(({ title }) => title).join(', ')}
          {coming.length > 5 ? ` y ${coming.length - 5} más` : ''}.
        </p>
      )}
      {both.length > 0 && (
        <div className="c2-group">
          <h3>Cambiadas en los dos sitios</h3>
          {both.map((item) => (
            <Chips
              key={item.id}
              label={[item.title, item.subtitle].filter(Boolean).join(', ')}
              options={[
                { value: 'local' as const, label: `La de aquí, ${when(item.localUpdatedAt)}` },
                { value: 'cloud' as const, label: `La de la nube, ${when(item.cloudUpdatedAt)}` },
              ]}
              isOn={(value) => choices[item.id] === value}
              onPress={(value) => choose(item.id, value)}
            />
          ))}
        </div>
      )}
      {here.length > 0 && (
        <div className="c2-group">
          <h3>Solo están aquí</h3>
          {here.map((item) => (
            <Chips
              key={item.id}
              label={[item.title, item.subtitle].filter(Boolean).join(', ')}
              options={[
                { value: 'local' as const, label: 'Subirla a la nube' },
                { value: 'local_only' as const, label: 'Dejarla solo aquí' },
              ]}
              isOn={(value) => choices[item.id] === value}
              onPress={(value) => choose(item.id, value)}
            />
          ))}
        </div>
      )}
      <button type="button" className="c2-main" disabled={isBusy} onClick={() => onApply(choices)}>
        {isBusy ? 'Descargando…' : 'Aplicar'}
      </button>
      <p className="c2-small">Lo que no sale en esta lista está igual en los dos sitios.</p>
    </Sheet>
  )
}
