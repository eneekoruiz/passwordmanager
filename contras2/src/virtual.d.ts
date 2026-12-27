declare module 'virtual:brand-marks' {
  /** Por marca (ver `brandKey`): su color, el trazado de su logotipo en 24 × 24 y, si tiene varios colores, sus piezas. */
  export const marks: Record<string, readonly [hex: string, path: string, colorful?: readonly [width: number, height: number, pieces: readonly (readonly [color: string, path: string])[]]]>
}
