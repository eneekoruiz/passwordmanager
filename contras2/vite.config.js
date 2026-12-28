import { fileURLToPath } from 'node:url'
import path from 'node:path'
import autoprefixer from 'autoprefixer'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import { defineConfig } from 'vite'
import { icons as logos } from '@iconify-json/logos'
import * as icons from 'simple-icons'
import * as retired from 'simple-icons-9'
import { VitePWA } from 'vite-plugin-pwa'
import { POPULAR_SERVICES } from '../src/data/popularServices'
import { ALIASES, BRANDS } from './src/core/brandColors'
import { brandKey } from './src/core/brandKey'
import tailwindConfig from './tailwind.config.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '..')

/**
 * `--mode demo` cambia la bóveda y los enlaces reales por unos inventados, para ver la cartera sin Firebase y sin
 * tocar ninguna bóveda. Va compilada aparte, en `/demo/`: en la app de verdad no entra nada de esto.
 */
function demoVault() {
  const swaps = [
    { ends: 'context/VaultContext', real: path.join(repo, 'src/context/VaultContext.tsx'), fake: path.join(here, 'demo/VaultContext.tsx') },
    { ends: '/share', real: path.join(repo, 'src/core/share.ts'), fake: path.join(here, 'demo/links.ts') },
  ]
  return {
    name: 'contras2-demo-vault',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      const swap = swaps.find(({ ends, fake }) => source.endsWith(ends) && importer !== fake)
      if (!swap) return null
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
      return resolved && path.normalize(resolved.id) === swap.real ? swap.fake : resolved
    },
  }
}

const LOGO = '/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=256&url=https://:host'

/** Webs cuyo nombre no coincide con el de su logotipo. */
const OTHER_NAMES = { booking: 'bookingdotcom', twitter: 'x', gemini: 'googlegemini', drive: 'googledrive', clashroyale: 'supercell', amazonprimevideo: 'primevideo', outlook: 'microsoftoutlook', chrome: 'googlechrome', onedrive: 'microsoftonedrive', aws: 'amazonaws', amazonwebservices: 'amazonaws' }

/** Los logotipos que no se entienden en un solo color, por su título, con su nombre en la colección `logos`. */
const COLORFUL = {
  google: 'google-icon', googlecloud: 'google-cloud', googlemaps: 'google-maps', googleplay: 'google-play-icon', googlechrome: 'chrome',
  microsoft: 'microsoft-icon', microsoftonedrive: 'microsoft-onedrive', slack: 'slack-icon', figma: 'figma', firebase: 'firebase-icon', gitlab: 'gitlab-icon',
}

/** `[ancho, alto, [[color, trazo]…]]`. Solo valen los que son trazos lisos, sin degradados ni recortes. */
function colorful(name) {
  const icon = logos.icons[COLORFUL[name]]
  if (!icon) return undefined
  const pieces = [...icon.body.matchAll(/<path ([^>]*)\/>/g)].map(([, tag]) => [/fill="(#[^"]+)"/.exec(tag)?.[1], / ?d="([^"]+)"/.exec(tag)?.[1]])
  if (pieces.some(([color, path]) => !color || !path)) throw new Error(`El logotipo de ${name} no son trazos lisos`)
  return [icon.width ?? logos.width, icon.height ?? logos.height, pieces]
}

/**
 * `virtual:brand-marks`: de los miles de logotipos de simple-icons, los de las webs que conoce la app.
 * La versión 9 trae los que algunas marcas retiraron después (Amazon, Microsoft, LinkedIn, Slack…).
 */
function brandMarks() {
  const id = 'virtual:brand-marks'
  return {
    name: 'contras2-brand-marks',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(source) {
      if (source !== `\0${id}`) return null
      const known = new Map()
      for (const icon of [...Object.values(retired), ...Object.values(icons)]) if (icon?.slug) for (const name of [icon.slug, icon.title]) known.set(brandKey(name), icon)
      const slugs = new Map()
      const add = (key, icon) => key && icon && !slugs.has(key) && slugs.set(key, icon)
      for (const [key, slug] of Object.entries(OTHER_NAMES)) add(key, known.get(slug))
      for (const { name, aliases = [], domain } of POPULAR_SERVICES) {
        const company = domain.split('/')[0].split('.').slice(-2)[0]
        const icon = [name, ...aliases, company].map((text) => known.get(brandKey(text))).find(Boolean)
        for (const text of [name, ...aliases]) add(brandKey(text), icon)
      }
      for (const key of [...Object.keys(BRANDS), ...Object.entries(ALIASES).flat()]) add(key, known.get(key))
      const used = [...new Set(slugs.values())]
      const list = used.map((icon, index) => `const i${index}=${JSON.stringify([icon.hex, icon.path, colorful(brandKey(icon.title))])}`).join('\n')
      const names = [...slugs].map(([key, icon]) => `${JSON.stringify(key)}:i${used.indexOf(icon)}`).join(',')
      return `${list}\nexport const marks={${names}}`
    },
  }
}

export default defineConfig(({ mode }) => ({
  root: here,
  // Mismas variables VITE_FIREBASE_* que la v1: se leen del .env de la raíz.
  envDir: repo,
  cacheDir: path.join(repo, 'node_modules/.vite-contras2'),
  // `/logo/<web>` es el icono de esa web. En producción lo reescribe `vercel.json`.
  server: { port: 5174, fs: { allow: [repo] }, proxy: { '/logo/': { target: 'https://t1.gstatic.com', changeOrigin: true, rewrite: (url) => LOGO.replace(':host', url.slice(6)) } } },
  css: { postcss: { plugins: [tailwindcss(tailwindConfig), autoprefixer()] } },
  plugins: [
    ...(mode === 'demo' ? [demoVault()] : []),
    brandMarks(),
    react(),
    mode !== 'demo' && VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/__/, /^\/demo(\/|$)/],
      },
    }),
  ],
  build: {
    outDir: path.join(here, 'dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-motion': ['framer-motion'],
          'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore'],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts', '../src/core/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
}))
