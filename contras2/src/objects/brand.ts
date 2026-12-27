import { useEffect, useSyncExternalStore } from 'react'
import { POPULAR_SERVICES } from '../../../src/data/popularServices'
import { getPlatformUrl } from '../../../src/utils/platformUtils'
import { markOf, skinOf, type Skin } from '../core/brands'
import type { Logo } from '../core/engraving'
import { ICON_SIDE, readIcon, type Icon } from '../core/icon'

/** Lo que hace falta de una marca para imprimir su tarjeta. */
export interface Brand {
  skin: Skin
  /** El de la cabecera, en 24 × 24 y del color del texto. */
  mark: string | null
  /** El grande, el que se graba. Mientras se busca, `undefined`. */
  logo: Logo | null | undefined
  /** El icono de la web tal cual, cuando no se entiende en un solo color. */
  picture: string | null
}

interface Site {
  isReady: boolean
  icon: Icon | null
  picture: string | null
}

const LOOKING: Site = { isReady: false, icon: null, picture: null }
/** Si a los tres segundos no ha llegado el icono, la tarjeta se graba sin él. */
const PATIENCE_MS = 3000
/** Por dominio. Solo en memoria: escribir en el dispositivo qué webs usas sería contarlo fuera de la bóveda. */
const sites = new Map<string, Site>()
const hosts = new Map<string, string | null>()
const brands = new Map<string, Brand>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** «BBVA Débito»: si el nombre entero no es una web, vale su primera palabra cuando es una conocida. */
function hostOf(name: string): string | null {
  const known = hosts.get(name)
  if (known !== undefined) return known
  const [first] = name.trim().toLowerCase().split(/\s+/)
  const url = getPlatformUrl(name) || (POPULAR_SERVICES.some((service) => service.name.toLowerCase() === first) ? getPlatformUrl(first) : '')
  const host = url ? new URL(url).hostname.replace(/^www\./, '') : null
  hosts.set(name, host)
  return host
}

export function brandOf(name: string): Brand {
  const known = brands.get(name)
  if (known) return known
  const mark = markOf(name)
  const host = mark ? null : hostOf(name)
  const { isReady, icon, picture } = (host && (sites.get(host) ?? LOOKING)) || { isReady: true, icon: null, picture: null }
  const brand: Brand = {
    skin: skinOf(name, icon?.colors),
    mark: mark?.path ?? icon?.mark ?? null,
    logo: mark?.logo ?? icon?.logo ?? (isReady ? null : undefined),
    picture,
  }
  brands.set(name, brand)
  return brand
}

/** La marca de una cuenta. Si la app no trae su logotipo, lo saca del icono de su web. */
export function useBrand(name: string): Brand {
  const brand = useSyncExternalStore(subscribe, () => brandOf(name))
  useEffect(() => {
    const host = markOf(name) ? null : hostOf(name)
    if (host && !sites.has(host)) void look(host)
  }, [name])
  return brand
}

async function look(host: string) {
  const settle = (site: Site) => {
    sites.set(host, site)
    for (const name of brands.keys()) if (hosts.get(name) === host) brands.delete(name)
    listeners.forEach((listener) => listener())
  }
  sites.set(host, LOOKING)
  const patience = setTimeout(() => settle({ ...LOOKING, isReady: true }), PATIENCE_MS)
  // Pasa por el servidor de la app: así se puede leer, y quien da los iconos no sabe quién los pide.
  const own = `/logo/${host}`
  const image = await load(own)
  const other = `https://icons.duckduckgo.com/ip3/${host}.ico`
  const site = image ? { isReady: true, icon: readIcon(pixelsOf(image)), picture: own } : { isReady: true, icon: null, picture: (await load(other)) ? other : null }
  clearTimeout(patience)
  settle(site)
}

async function load(url: string): Promise<HTMLImageElement | null> {
  const image = new Image()
  image.referrerPolicy = 'no-referrer'
  image.src = url
  try {
    await image.decode()
  } catch {
    return null
  }
  // El buscador de iconos devuelve un globo de 16 px cuando no conoce la web.
  return image.naturalWidth > 16 ? image : null
}

function pixelsOf(image: HTMLImageElement): Uint8ClampedArray {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = ICON_SIDE
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  const scale = ICON_SIDE / Math.max(image.naturalWidth, image.naturalHeight)
  const [width, height] = [image.naturalWidth * scale, image.naturalHeight * scale]
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, (ICON_SIDE - width) / 2, (ICON_SIDE - height) / 2, width, height)
  return context.getImageData(0, 0, ICON_SIDE, ICON_SIDE).data
}
