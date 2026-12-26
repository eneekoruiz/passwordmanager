/**
 * Shim de compatibilidad (paridad Contras / Contras 2): este era un duplicado del
 * `TotpDisplay` compartido; la única implementación es `../TotpDisplay`. Este
 * archivo solo existe porque la subida por snapshot del conector de GitHub no
 * admite borrados; puede eliminarse tras fusionar con un `git push` normal.
 */
export * from '../TotpDisplay'
