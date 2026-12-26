/**
 * Shim de compatibilidad (paridad Contras / Contras 2): la suite real vive ahora en
 * `src/core/files/backup.test.ts`, compartida por ambas interfaces. Este archivo solo existe porque la
 * subida por snapshot del conector de GitHub no admite borrados; puede eliminarse
 * tras fusionar con un `git push` normal. Está excluido en `contras2/vite.config.js`
 * para no duplicar la suite.
 */
export {}
