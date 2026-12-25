import { marks } from 'virtual:brand-marks'
import { brandKey } from './brandKey'

/** Cómo es la tarjeta de una marca. */
export interface Skin {
  from: string
  to: string
  /** Color de las líneas del grabado. */
  line: string
  /** Texto legible encima. */
  ink: '#ffffff' | '#14171a'
}

/** De arriba abajo y, si la marca tiene un segundo color, el de las líneas del grabado. */
type BrandColors = readonly [from: string, to: string, line?: string]

const BRANDS: Record<string, BrandColors> = {
  '1password': ['#0572ec', '#0a4fa8'],
  adobe: ['#e8180c', '#a80f06'],
  airbnb: ['#ff5a5f', '#d81e55'],
  aliexpress: ['#f0402e', '#c4240f'],
  amazon: ['#2b3a4d', '#141c27', '#ff9900'],
  amazonprimevideo: ['#0f8fd0', '#0a4f86'],
  amazonwebservices: ['#2a3645', '#161e2a', '#ff9900'],
  apple: ['#f7f7f9', '#d6d8dc'],
  asana: ['#f06a6a', '#cf4256'],
  atlassian: ['#0c66e4', '#09347a'],
  bbva: ['#0b3f86', '#061f45', '#49a5e6'],
  binance: ['#f3bf26', '#d99c05'],
  bitwarden: ['#175ddc', '#0f3f97'],
  booking: ['#0a56b3', '#003580'],
  cabify: ['#7a4fdd', '#4f2aa6'],
  caixabank: ['#0a8fc4', '#075b84'],
  canva: ['#0b9fb3', '#6a31d8'],
  carrefour: ['#0a5cad', '#063a72', '#e3232c'],
  chatgpt: ['#12996f', '#0b6a50'],
  claude: ['#d97757', '#b4532f'],
  cloudflare: ['#f38020', '#c95f0c'],
  coinbase: ['#0052ff', '#0036a8'],
  decathlon: ['#3b49c9', '#252f8c'],
  discord: ['#5865f2', '#3b46c4'],
  disney: ['#1546c2', '#0a1a5c'],
  docker: ['#2088dc', '#0f5a99'],
  dropbox: ['#0061ff', '#0041ab'],
  duolingo: ['#58cc02', '#3f9b00'],
  ebay: ['#e53238', '#a81d22'],
  elcorteingles: ['#0b7d43', '#05552c'],
  epicgames: ['#3a3a3d', '#1b1b1d'],
  etsy: ['#f1641e', '#c2470b'],
  facebook: ['#1877f2', '#0d55b5'],
  figma: ['#2c2c2f', '#151517', '#a259ff'],
  firebase: ['#ffb62e', '#f07c12'],
  garmin: ['#23262a', '#0c0e10', '#1f9cf0'],
  github: ['#30363d', '#0d1117'],
  gitlab: ['#fc6d26', '#d33f1c'],
  glovo: ['#ffc83d', '#f5ad12'],
  google: ['#ffffff', '#e8ebef', '#4285f4'],
  heroku: ['#6b4a9c', '#432874'],
  ikea: ['#0a62ac', '#003f74', '#fbda0c'],
  ing: ['#ff6a10', '#d94f00'],
  instagram: ['#8a3ab9', '#f0633a'],
  justeat: ['#ff8a1c', '#e26a00'],
  linkedin: ['#0a66c2', '#084686'],
  mediamarkt: ['#df0000', '#9c0000'],
  messenger: ['#1a86ff', '#7b3df0'],
  microsoft: ['#41454b', '#24272b', '#00a4ef'],
  movistar: ['#0b9bea', '#075a94'],
  netflix: ['#26090b', '#0c0304', '#e50914'],
  nintendo: ['#e60012', '#a3000d'],
  notion: ['#ffffff', '#e9e8e4'],
  orange: ['#ff7f11', '#df5f00'],
  outlook: ['#1080dd', '#0a4f92'],
  paypal: ['#0a5bbd', '#00296b', '#33a4ea'],
  pinterest: ['#e60023', '#a50019'],
  playstation: ['#0a62c0', '#00296b'],
  proton: ['#7552ff', '#4a2bd0'],
  reddit: ['#ff4a0d', '#cf3400'],
  revolut: ['#2a2e33', '#101214'],
  ryanair: ['#0f3f9e', '#07265f', '#f1c933'],
  samsung: ['#1d33b8', '#111f77'],
  santander: ['#ec0000', '#a80000'],
  shopify: ['#6d9c35', '#456a1b'],
  slack: ['#5a1f5b', '#360f37', '#ecb22e'],
  snapchat: ['#fffc33', '#f2e600'],
  spotify: ['#1ed760', '#14a546'],
  steam: ['#2a475e', '#131d29', '#66c0f4'],
  strava: ['#fc5510', '#c93b00'],
  stripe: ['#6b63ff', '#4438d6'],
  supabase: ['#2b3a33', '#121a16', '#3ecf8e'],
  telegram: ['#2ba4e0', '#1a76a8'],
  tiktok: ['#1d1d20', '#060607', '#fe2c55'],
  trello: ['#0f6cc7', '#0a4685'],
  twitch: ['#9146ff', '#6420c9'],
  uber: ['#2a2a2c', '#0b0b0c'],
  ubereats: ['#0ab35c', '#067a3e'],
  vercel: ['#2b2b2e', '#09090a'],
  vinted: ['#0b8f98', '#075d64'],
  vodafone: ['#e60000', '#a10000'],
  vueling: ['#ffd21f', '#f4bb00'],
  wallapop: ['#13b8a7', '#0a8073'],
  whatsapp: ['#1fae5c', '#0e7568'],
  wise: ['#9fe870', '#7fcf4c'],
  x: ['#24282d', '#07090b'],
  xbox: ['#138a13', '#0a5a0a'],
  xiaomi: ['#ff6f0f', '#dd5200'],
  youtube: ['#f20c0c', '#a80000'],
  zara: ['#2b2b2d', '#111112'],
  zoom: ['#1a66ff', '#0b45c2'],
}

const ALIASES: Record<string, string> = {
  amazonprime: 'amazonprimevideo',
  anthropic: 'claude',
  appleid: 'apple',
  aws: 'amazonwebservices',
  bookingcom: 'booking',
  disneyplus: 'disney',
  gmail: 'google',
  hotmail: 'outlook',
  icloud: 'apple',
  jira: 'atlassian',
  meta: 'facebook',
  office365: 'microsoft',
  openai: 'chatgpt',
  playstationnetwork: 'playstation',
  primevideo: 'amazonprimevideo',
  protonmail: 'proton',
  psn: 'playstation',
  twitter: 'x',
}

/** Para lo que no se conoce: tonos de tarjeta de verdad, ninguno chillón. */
const FALLBACK: BrandColors[] = [
  ['#2f6f8f', '#1b465d'],
  ['#8a4b5e', '#5b2c3b'],
  ['#4a6b46', '#2d452b'],
  ['#6a5a94', '#42365f'],
  ['#a0642f', '#6d3f17'],
  ['#3d5f9c', '#243c69'],
  ['#2f7f76', '#1a4f49'],
  ['#8f4238', '#5c251f'],
  ['#59636e', '#363d45'],
  ['#7a6a2e', '#4e4218'],
]

/** «Google Drive», «Amazon España», «github.com»: si el nombre entero no es una marca, vale su primera palabra. */
function lookup<T>(name: string, table: Record<string, T>): T | undefined {
  const own = (key: string) => (Object.hasOwn(table, key) ? table[key] : undefined)
  const find = (text: string) => {
    const key = brandKey(text)
    return own(key) ?? own(ALIASES[key] ?? '')
  }
  return find(name) ?? find(name.trim().split(/[\s.\-_/]+/)[0] ?? '')
}

function hash(text: string): number {
  let value = 7
  for (const char of text) value = (value * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return value
}

const channels = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))

export function mix(a: string, b: string, amount: number): string {
  const [from, to] = [channels(a), channels(b)]
  return `#${from.map((value, index) => Math.round(value + (to[index] - value) * amount).toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const part = value / 255
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

/** Una marca que solo trae un color: el negro puro se levanta un poco, para que se vea que es una tarjeta. */
function fromOneColor(hex: string): BrandColors {
  return luminance(hex) < 0.012 ? ['#2e3033', '#0c0d0e'] : [hex, mix(hex, '#000000', 0.32)]
}

export function skinOf(name: string): Skin {
  const mark = markOf(name)
  const colors = lookup(name, BRANDS) ?? (mark ? fromOneColor(mark.color) : FALLBACK[hash(brandKey(name)) % FALLBACK.length])
  return skinFrom(colors)
}

export function skinFrom([from, to, line]: BrandColors): Skin {
  // Blanco salvo que en la parte clara de la tarjeta se lea mal.
  const ink = contrast('#ffffff', from) >= 2.8 ? '#ffffff' : '#14171a'
  return { from, to, ink, line: line ?? (ink === '#ffffff' ? mix(from, '#ffffff', 0.62) : mix(to, '#000000', 0.62)) }
}

/** El logotipo, si va dentro de la app. Así no hay que pedírselo a nadie ni decir qué webs usas. */
export function markOf(name: string): { color: string; path: string } | null {
  const mark = lookup(name, marks)
  return mark ? { color: `#${mark[0].toLowerCase()}`, path: mark[1] } : null
}

export function initialOf(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?'
}

export const KNOWN_BRANDS = Object.keys(BRANDS)
export const BRAND_ALIASES = ALIASES
