import { fileURLToPath } from 'node:url'
import path from 'node:path'
import autoprefixer from 'autoprefixer'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import { defineConfig } from 'vite'
import * as icons from 'simple-icons'
import { VitePWA } from 'vite-plugin-pwa'
import { POPULAR_SERVICES } from '../src/data/popularServices'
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
    { ends: '/links', real: path.join(here, 'src/share/links.ts'), fake: path.join(here, 'demo/links.ts') },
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

/** Webs cuyo nombre no coincide con el de su logotipo. */
const OTHER_NAMES = { booking: 'bookingdotcom', twitter: 'x', gemini: 'googlegemini', drive: 'googledrive', clashroyale: 'supercell' }

/** `virtual:brand-marks`: de los miles de logotipos de simple-icons, los de las webs que conoce la app. */
function brandMarks() {
  const id = 'virtual:brand-marks'
  return {
    name: 'contras2-brand-marks',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(source) {
      if (source !== `\0${id}`) return null
      const known = new Map()
      for (const icon of Object.values(icons)) for (const name of [icon.slug, icon.title]) known.set(brandKey(name), icon)
      const slugs = new Map()
      const add = (key, icon) => key && icon && !slugs.has(key) && slugs.set(key, icon)
      for (const { name, aliases = [], domain } of POPULAR_SERVICES) {
        const company = domain.split('/')[0].split('.').slice(-2)[0]
        const icon = [name, ...aliases, company].map((text) => known.get(brandKey(text))).find(Boolean)
        for (const text of [name, ...aliases]) add(brandKey(text), icon)
      }
      for (const [key, slug] of Object.entries(OTHER_NAMES)) add(key, known.get(slug))
      const used = [...new Set(slugs.values())]
      const list = used.map((icon, index) => `const i${index}=${JSON.stringify([icon.hex, icon.path])}`).join('\n')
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
  server: { port: 5174, fs: { allow: [repo] } },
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
  test: { include: ['src/**/*.test.ts'] },
}))
