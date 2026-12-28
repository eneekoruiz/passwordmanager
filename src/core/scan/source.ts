import { decode } from '../files/pictures'
import { SEARCH_SIZE, findCards, guess, refine, type Quad } from './detect'
import { SCAN_WIDTH, brighten, flatten, sizeFor } from './warp'

/** La foto, tan grande como hace falta para que se lea la letra pequeña y no más de lo que aguanta un móvil. */
const MAX_SIDE = 3600
const REFINE_SIDE = 1400

export const openPhoto = (file: Blob) => decode(file, MAX_SIDE)

function shrink(photo: HTMLCanvasElement, side: number): { pixels: ImageData; scale: number } {
  const scale = Math.min(1, side / Math.max(photo.width, photo.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(photo.width * scale)
  canvas.height = Math.round(photo.height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(photo, 0, 0, canvas.width, canvas.height)
  return { pixels: context.getImageData(0, 0, canvas.width, canvas.height), scale }
}

const times = (quad: Quad, by: number) => quad.map(({ x, y }) => ({ x: x * by, y: y * by })) as Quad

/** Las tarjetas que hay en la foto. Si no se ve ninguna, un marco en el centro para ajustarlo a mano. */
export function searchPhoto(photo: HTMLCanvasElement): { quads: Quad[]; isGuess: boolean } {
  const small = shrink(photo, SEARCH_SIZE)
  const found = findCards(small.pixels)
  if (found.length === 0) return { quads: [guess(photo.width, photo.height)], isGuess: true }
  const large = shrink(photo, REFINE_SIDE)
  const near = found.map((quad) => times(quad, large.scale / small.scale))
  return { quads: refine(large.pixels, near).map((quad) => times(quad, 1 / large.scale)), isGuess: false }
}

/** Recorta una tarjeta de la foto: recta, sin fondo y con buena luz. */
export function cutCard(photo: HTMLCanvasElement, quad: Quad): HTMLCanvasElement {
  // Un pelo hacia dentro, para que no quede un hilo de mesa en el canto.
  const centre = { x: quad.reduce((sum, { x }) => sum + x, 0) / 4, y: quad.reduce((sum, { y }) => sum + y, 0) / 4 }
  const tight = quad.map(({ x, y }) => ({ x: centre.x + (x - centre.x) * 0.993, y: centre.y + (y - centre.y) * 0.993 })) as Quad

  const [xs, ys] = [tight.map(({ x }) => x), tight.map(({ y }) => y)]
  const left = Math.max(0, Math.floor(Math.min(...xs)) - 2)
  const top = Math.max(0, Math.floor(Math.min(...ys)) - 2)
  const wide = Math.min(photo.width, Math.ceil(Math.max(...xs)) + 2) - left
  const high = Math.min(photo.height, Math.ceil(Math.max(...ys)) + 2) - top

  // Si en la foto es mucho más grande que el resultado, se reduce antes: así no parpadea la letra fina.
  const long = Math.hypot(tight[1].x - tight[0].x, tight[1].y - tight[0].y)
  const scale = Math.min(1, (SCAN_WIDTH * 1.35) / long)
  const part = document.createElement('canvas')
  part.width = Math.max(2, Math.round(wide * scale))
  part.height = Math.max(2, Math.round(high * scale))
  const context = part.getContext('2d', { willReadFrequently: true })!
  context.imageSmoothingQuality = 'high'
  context.drawImage(photo, left, top, wide, high, 0, 0, part.width, part.height)

  const inside = tight.map(({ x, y }) => ({ x: ((x - left) * part.width) / wide, y: ((y - top) * part.height) / high })) as Quad
  const { width, height } = sizeFor(quad)
  const card = brighten(flatten(context.getImageData(0, 0, part.width, part.height), inside, width, height))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.putImageData(new ImageData(card.data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0)
  return canvas
}

/** Del revés: media vuelta. */
export function turnOver(card: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = card.width
  canvas.height = card.height
  const context = canvas.getContext('2d')!
  context.translate(card.width, card.height)
  context.rotate(Math.PI)
  context.drawImage(card, 0, 0)
  return canvas
}

/** Volver a codificarla quita también lo que la cámara apunta en la foto: dónde y cuándo se hizo, y con qué móvil. */
export const toJpeg = (card: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => card.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No se pudo guardar la imagen.'))), 'image/jpeg', 0.88))
