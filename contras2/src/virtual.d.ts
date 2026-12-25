declare module 'virtual:brand-marks' {
  /** Por marca (ver `brandKey`): su color y el trazado de su logotipo en 24 × 24. */
  export const marks: Record<string, readonly [hex: string, path: string]>
}
