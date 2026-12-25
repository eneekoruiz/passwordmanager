import { CameraIcon } from '../ui/icons'

interface PickProps {
  text: string
  isBusy: boolean
  onTake: (file: File | undefined) => void
  skip: { label: string; onSelect: () => void } | null
}

/** De dónde sale la foto: la cámara del móvil o una que ya está hecha. */
export function Pick({ text, isBusy, onTake, skip }: PickProps) {
  return (
    <div className="c2-pick-step">
      <span className="c2-pick-art" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <p>{text}</p>
      <div className="c2-buttons">
        <label className="c2-main">
          <CameraIcon />
          {isBusy ? 'Abriendo…' : 'Hacer una foto'}
          <input type="file" accept="image/*" capture="environment" disabled={isBusy} onChange={(event) => onTake(event.target.files?.[0])} />
        </label>
        <label className="c2-plain is-lined">
          Elegir una que ya tengo
          <input type="file" accept="image/*" disabled={isBusy} onChange={(event) => onTake(event.target.files?.[0])} />
        </label>
        {skip && (
          <button type="button" className="c2-quiet" onClick={skip.onSelect}>
            {skip.label}
          </button>
        )}
      </div>
    </div>
  )
}
