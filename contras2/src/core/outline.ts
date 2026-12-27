/** Cuentas sobre una rejilla: a qué distancia queda cada punto de una forma y por dónde pasan sus curvas de nivel. */

export interface Grid {
  width: number
  height: number
  /** Fila a fila. */
  data: Float32Array
}

const FAR = 1e20

/**
 * Distancia de cada casilla al borde de la forma: positiva fuera, negativa dentro. La forma llega como opacidad, de 0 a 1,
 * y los bordes a medias afinan la cuenta por debajo de una casilla. (Felzenszwalb y Huttenlocher, 2012.)
 */
export function distances({ width, height, data }: Grid): Grid {
  const outside = new Float64Array(data.length)
  const inside = new Float64Array(data.length)
  data.forEach((alpha, i) => {
    outside[i] = alpha >= 1 ? 0 : alpha <= 0 ? FAR : Math.max(0, 0.5 - alpha) ** 2
    inside[i] = alpha >= 1 ? FAR : alpha <= 0 ? 0 : Math.max(0, alpha - 0.5) ** 2
  })
  spread(outside, width, height)
  spread(inside, width, height)
  return { width, height, data: data.map((_, i) => Math.sqrt(outside[i]) - Math.sqrt(inside[i])) }
}

/** Lleva a cada casilla el cuadrado de su distancia a la más cercana que valga cero: primero por columnas y luego por filas. */
function spread(grid: Float64Array, width: number, height: number) {
  const size = Math.max(width, height)
  const [values, tops, from] = [new Float64Array(size), new Uint16Array(size), new Float64Array(size + 1)]
  const line = (start: number, step: number, length: number) => {
    let last = 0
    values[0] = grid[start]
    tops[0] = 0
    from[0] = -FAR
    from[1] = FAR
    for (let q = 1; q < length; q += 1) {
      values[q] = grid[start + q * step]
      const crossing = () => (values[q] - values[tops[last]] + q * q - tops[last] ** 2) / (q - tops[last]) / 2
      let cross = crossing()
      while (cross <= from[last] && last > 0) {
        last -= 1
        cross = crossing()
      }
      last += 1
      tops[last] = q
      from[last] = cross
      from[last + 1] = FAR
    }
    for (let q = 0, k = 0; q < length; q += 1) {
      while (from[k + 1] < q) k += 1
      grid[start + q * step] = values[tops[k]] + (q - tops[k]) ** 2
    }
  }
  for (let x = 0; x < width; x += 1) line(x, width, height)
  for (let y = 0; y < height; y += 1) line(y * width, 1, width)
}

/** Las curvas de nivel, en tramos sueltos: x0, y0, x1, y1, x0, y0… Los niveles, de menor a mayor. */
export function contours({ width, height, data }: Grid, levels: readonly number[]): Float32Array {
  const out: number[] = []
  const cross = (level: number, a: number, b: number, ax: number, ay: number, bx: number, by: number) => {
    if (a < level === b < level) return
    const t = (level - a) / (b - a)
    out.push(ax + (bx - ax) * t, ay + (by - ay) * t)
  }
  for (let y = 0; y < height - 1; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      const i = y * width + x
      const [a, b, c, d] = [data[i], data[i + 1], data[i + width + 1], data[i + width]]
      const top = Math.max(a, b, c, d)
      const bottom = Math.min(a, b, c, d)
      for (const level of levels) {
        if (level > top) break
        if (level <= bottom) continue
        cross(level, a, b, x, y, x + 1, y)
        cross(level, b, c, x + 1, y, x + 1, y + 1)
        cross(level, c, d, x + 1, y + 1, x, y + 1)
        cross(level, d, a, x, y + 1, x, y)
      }
    }
  }
  return Float32Array.from(out)
}

/** Por dónde sale el contorno de una casilla según qué esquinas quedan dentro (arriba izquierda, arriba derecha, abajo derecha, abajo izquierda). */
const EXITS: readonly (readonly [from: number, to: number])[][] = [
  [], [[3, 2]], [[2, 1]], [[3, 1]], [[1, 0]], [[1, 0], [3, 2]], [[2, 0]], [[3, 0]],
  [[0, 3]], [[0, 2]], [[0, 3], [2, 1]], [[0, 1]], [[1, 3]], [[1, 2]], [[2, 3]], [],
]

/** El contorno de lo que pasa de `level`, en vueltas cerradas y listo para un `<path>`; los huecos giran al revés. */
export function trace({ width, height, data }: Grid, level: number, scale: number): string {
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : data[y * width + x])
  const next = new Map<number, number>()
  const row = width + 2
  // Cada cruce cae en un lado de la rejilla, y cada lado tiene su número: así se cosen los tramos.
  const side = (x: number, y: number, exit: number) =>
    exit === 0 ? ((y + 1) * row + x + 1) * 2 : exit === 1 ? ((y + 1) * row + x + 2) * 2 + 1 : exit === 2 ? ((y + 2) * row + x + 1) * 2 : ((y + 1) * row + x + 1) * 2 + 1
  for (let y = -1; y < height; y += 1) {
    for (let x = -1; x < width; x += 1) {
      const corners = [at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)]
      const shape = corners.reduce((bits, value) => bits * 2 + Number(value >= level), 0)
      for (const [from, to] of EXITS[shape]) next.set(side(x, y, from), side(x, y, to))
    }
  }
  const point = (id: number): string => {
    const cell = id >> 1
    const [x, y] = [(cell % row) - 1, Math.floor(cell / row) - 1]
    const isUpright = id % 2 === 1
    const [a, b] = [at(x, y), isUpright ? at(x, y + 1) : at(x + 1, y)]
    const t = (level - a) / (b - a)
    return [x + 0.5 + (isUpright ? 0 : t), y + 0.5 + (isUpright ? t : 0)].map((value) => Math.round(value * scale * 100) / 100).join(' ')
  }
  const loops: string[] = []
  while (next.size > 0) {
    const loop: string[] = []
    let id: number | undefined = next.keys().next().value
    while (id !== undefined && next.has(id)) {
      const following: number = next.get(id)!
      next.delete(id)
      loop.push(point(id))
      id = following
    }
    if (loop.length > 7) loops.push(`M${loop.join('L')}Z`)
  }
  return loops.join('')
}
