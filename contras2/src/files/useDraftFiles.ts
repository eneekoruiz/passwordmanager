/**
 * Shim de compatibilidad (paridad Contras / Contras 2): la implementación compartida
 * vive ahora en `src/core/files/useDraftFiles.ts` y es la que usan ambas interfaces; solo cambia la UI.
 * Este archivo solo existe porque la subida por snapshot del conector de GitHub no
 * admite borrados; puede eliminarse tras fusionar con un `git push` normal.
 */
export * from '../../../src/core/files/useDraftFiles'
