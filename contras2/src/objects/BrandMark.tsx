import { initialOf } from '../core/brands'
import { useBrand } from './brand'
import { isWord } from './place'

/** El logotipo en pequeño; si es demasiado complicado, el icono de la web, y si no hay ninguno que se lea, la inicial. */
export function BrandMark({ name }: { name: string }) {
  const { mark, picture, logo } = useBrand(name)
  const isLegible = !logo || !isWord(logo)
  if (mark && isLegible) {
    return (
      <svg className="c2-brand" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={mark} />
      </svg>
    )
  }
  return (
    <span className={`c2-brand is-site${picture && isLegible ? ' is-ready' : ''}`} aria-hidden="true">
      {picture && isLegible ? <img src={picture} alt="" decoding="async" referrerPolicy="no-referrer" /> : initialOf(name)}
    </span>
  )
}
