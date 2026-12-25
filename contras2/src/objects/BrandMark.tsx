import { useEffect, useMemo, useState } from 'react'
import { getPlatformUrl } from '../../../src/utils/platformUtils'
import { initialOf, markOf } from '../core/brands'

const good = new Map<string, string>()

function sourcesFor(name: string): string[] {
  const url = getPlatformUrl(name)
  if (!url) return []
  const host = new URL(url).hostname.replace(/^www\./, '')
  return [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`,
    `https://icons.duckduckgo.com/ip3/${host}.ico`,
  ]
}

/** El logotipo impreso en la tarjeta; si no va dentro de la app, el icono de la web, y si tampoco, la inicial. */
export function BrandMark({ name }: { name: string }) {
  const mark = useMemo(() => markOf(name), [name])
  if (!mark) return <SiteIcon name={name} />
  return (
    <svg className="c2-brand" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={mark.path} />
    </svg>
  )
}

function SiteIcon({ name }: { name: string }) {
  const sources = useMemo(() => sourcesFor(name), [name])
  const [index, setIndex] = useState(0)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const known = good.get(name)
    setIndex(known ? Math.max(0, sources.indexOf(known)) : 0)
    setReady(Boolean(known))
  }, [name, sources])

  const source = sources[index]
  const next = () => {
    setReady(false)
    setIndex((value) => value + 1)
  }

  return (
    <span className={`c2-brand is-site${ready ? ' is-ready' : ''}`} aria-hidden="true">
      {!ready && initialOf(name)}
      {source && (
        <img
          key={source}
          src={source}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(event) => {
            // El buscador de iconos devuelve un globo de 16 px cuando no conoce la web.
            if (event.currentTarget.naturalWidth <= 16) return next()
            good.set(name, source)
            setReady(true)
          }}
          onError={next}
        />
      )}
    </span>
  )
}
