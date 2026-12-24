import { fileURLToPath } from 'node:url'
import path from 'node:path'
import autoprefixer from 'autoprefixer'
import react from '@vitejs/plugin-react'
import tailwindcss from 'tailwindcss'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import tailwindConfig from './tailwind.config.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '..')

/**
 * `--mode demo` cambia el VaultContext real por uno con cuentas inventadas, para ver
 * la cartera sin Firebase y sin tocar ninguna bóveda. Nunca entra en `build:2`.
 */
function demoVault() {
  const real = path.join(repo, 'src/context/VaultContext.tsx')
  const fake = path.join(here, 'demo/VaultContext.tsx')
  return {
    name: 'contras2-demo-vault',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!source.endsWith('context/VaultContext')) return null
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
      return resolved && path.normalize(resolved.id) === real ? fake : resolved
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
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/__/],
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
