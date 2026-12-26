/** Tarjetas inventadas, dibujadas como si se hubieran escaneado. Los documentos llevan escrito que son una muestra. */
import type { FileAttachment } from '../../src/types'
import { saveFile } from '../../src/core/files/store'
import { toJpeg } from '../../src/core/scan/source'

const W = 1012
const H = 638
type Draw = (c: CanvasRenderingContext2D) => void

const FONT = "'Mona Sans', system-ui, sans-serif"

function paint(draw: Draw, seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')!
  draw(c)
  // La luz de una lámpara y algo de ruido: es una foto, no un dibujo.
  const light = c.createRadialGradient(W * (0.2 + (seed % 5) * 0.13), -60, 40, W * 0.5, H * 0.5, W * 0.85)
  light.addColorStop(0, 'rgba(255,255,255,0.3)')
  light.addColorStop(0.45, 'rgba(255,255,255,0)')
  light.addColorStop(1, 'rgba(0,0,0,0.22)')
  c.fillStyle = light
  c.fillRect(0, 0, W, H)
  const pixels = c.getImageData(0, 0, W, H)
  let state = seed * 7919 + 1
  for (let i = 0; i < pixels.data.length; i += 4) {
    state = (state * 1103515245 + 12345) & 0x7fffffff
    const by = ((state >> 16) % 13) - 6
    for (let k = 0; k < 3; k += 1) pixels.data[i + k] += by
  }
  c.putImageData(pixels, 0, 0)
  return canvas
}

const text = (c: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, weight = 600, color = '#fff') => {
  c.fillStyle = color
  c.font = `${weight} ${size}px ${FONT}`
  c.fillText(value, x, y)
}

function barcode(c: CanvasRenderingContext2D, x: number, y: number, width: number, height: number) {
  c.fillStyle = '#fff'
  c.fillRect(x - 22, y - 20, width + 44, height + 62)
  c.fillStyle = '#111'
  for (let at = 0, i = 3; at < width; i = (i * 37 + 11) % 97) {
    const bar = 2 + (i % 5) * 1.6
    c.fillRect(x + at, y, bar, height)
    at += bar + 2 + (i % 3) * 2.4
  }
  text(c, '7 340018 220491', x + width / 2 - 104, y + height + 32, 26, 500, '#111')
}

const library: Draw = (c) => {
  c.fillStyle = '#0d5a63'
  c.fillRect(0, 0, W, H)
  // Lomos de libros
  const spines = ['#f2b441', '#e7603b', '#f4ead5', '#3aa394', '#12333a', '#e98f9d', '#f4ead5', '#f2b441', '#3aa394', '#e7603b']
  let x = 470
  spines.forEach((color, i) => {
    const w = 38 + ((i * 29) % 34)
    c.fillStyle = color
    c.fillRect(x, 120 + ((i * 53) % 120), w, H)
    c.fillStyle = 'rgba(0,0,0,0.18)'
    c.fillRect(x + w - 6, 120 + ((i * 53) % 120), 6, H)
    x += w + 3
  })
  text(c, 'Biblioteca', 60, 128, 74, 780)
  text(c, 'de Itsasalde', 60, 200, 74, 780)
  text(c, 'Ane Etxeberria', 60, 540, 38, 560)
  text(c, 'Socia 20491', 60, 584, 30, 460)
}
const libraryBack: Draw = (c) => {
  c.fillStyle = '#f4ead5'
  c.fillRect(0, 0, W, H)
  c.fillStyle = '#0d5a63'
  c.fillRect(0, 0, W, 96)
  barcode(c, 250, 190, 510, 170)
  text(c, 'Si la encuentras, déjala en cualquier biblioteca.', 150, 520, 32, 480, '#0d3b41')
}
const climbing: Draw = (c) => {
  c.fillStyle = '#16171a'
  c.fillRect(0, 0, W, H)
  c.lineWidth = 9
  for (let i = 0; i < 26; i += 1) {
    c.strokeStyle = `hsl(${14 + i * 1.6} 92% ${58 - i * 0.7}%)`
    c.beginPath()
    for (let x = -20; x <= W + 20; x += 12) {
      const ridge = Math.exp(-(((x - 690) / 210) ** 2)) * 300 + Math.exp(-(((x - 330) / 150) ** 2)) * 150
      const y = 660 - ridge + i * 24 + Math.sin(x / 90 + i * 0.3) * 6
      if (x === -20) c.moveTo(x, y)
      else c.lineTo(x, y)
    }
    c.stroke()
  }
  text(c, 'Rocódromo Harkaitz', 56, 116, 62, 760)
  text(c, 'Bono anual', 56, 168, 34, 480)
}

/** Un documento de muestra: tono, año y una silueta. Nada de escudos ni datos. */
const sample =
  (label: string, year: string, tones: [string, string, string], hair: 'child' | 'teen' | 'adult'): Draw =>
  (c) => {
    const [light, mid, ink] = tones
    const base = c.createLinearGradient(0, 0, W, H)
    base.addColorStop(0, light)
    base.addColorStop(1, mid)
    c.fillStyle = base
    c.fillRect(0, 0, W, H)
    c.strokeStyle = ink
    c.globalAlpha = 0.16
    c.lineWidth = 2
    for (let i = 0; i < 46; i += 1) {
      c.beginPath()
      for (let x = 0; x <= W; x += 10) c.lineTo(x, i * 15 + Math.sin(x / 60 + i * 0.42) * 16)
      c.stroke()
    }
    c.globalAlpha = 1
    // Foto: una silueta con otro peinado en cada una.
    c.fillStyle = '#fff'
    c.fillRect(56, 150, 268, 348)
    c.save()
    c.beginPath()
    c.rect(56, 150, 268, 348)
    c.clip()
    c.fillStyle = mid
    c.fillRect(56, 150, 268, 348)
    const small = hair === 'child' ? 0.82 : 1
    const head = { x: 190, y: hair === 'child' ? 330 : 300 }
    c.fillStyle = ink
    c.beginPath()
    if (hair === 'child') {
      c.ellipse(head.x, head.y - 8, 80, 76, 0, 0, Math.PI * 2)
      c.ellipse(head.x - 86, head.y + 20, 26, 40, 0.3, 0, Math.PI * 2)
      c.ellipse(head.x + 86, head.y + 20, 26, 40, -0.3, 0, Math.PI * 2)
    } else if (hair === 'teen') {
      c.roundRect(head.x - 88, head.y - 92, 176, 230, 80)
    } else {
      c.ellipse(head.x, head.y - 20, 86, 84, 0, 0, Math.PI * 2)
      c.ellipse(head.x + 34, head.y - 112, 34, 32, 0, 0, Math.PI * 2)
    }
    c.fill()
    c.fillStyle = light
    c.beginPath()
    c.ellipse(head.x, head.y + 14, 58 * small, 72 * small, 0, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = ink
    c.beginPath()
    c.ellipse(head.x, 520, 132 * small, 92, 0, 0, Math.PI * 2)
    c.fill()
    c.restore()
    text(c, label, 56, 102, 58, 760, ink)
    text(c, year, W - 190, 102, 58, 760, ink)
    c.globalAlpha = 0.5
    c.fillStyle = ink
    ;[330, 250, 410, 190, 290].forEach((w, i) => c.fillRect(372, 174 + i * 60, w, 18))
    c.globalAlpha = 1
    text(c, 'Muestra, no es un documento', 56, 578, 40, 640, ink)
  }

export type ScanName = keyof typeof SCANS
const SCANS = {
  library,
  libraryBack,
  climbing,
  dni2026: sample('DNI', '2026', ['#dfe9f1', '#a9c1d3', '#1d3a52'], 'adult'),
  dni2021: sample('DNI', '2021', ['#efe6ec', '#cdaec4', '#5b2a4f'], 'teen'),
  dni2016: sample('DNI', '2016', ['#e6eedd', '#b3cba0', '#2f4a22'], 'child'),
  family2025: sample('Familia numerosa', '2025', ['#fbeacb', '#e9b872', '#5a3407'], 'adult'),
  family2014: sample('Familia numerosa', '2014', ['#e3ecef', '#9fc0c9', '#17434f'], 'child'),
  card: ((c) => {
    const base = c.createLinearGradient(0, 0, W, H)
    base.addColorStop(0, '#ff6f61')
    base.addColorStop(0.55, '#c23a8e')
    base.addColorStop(1, '#4b2bb0')
    c.fillStyle = base
    c.fillRect(0, 0, W, H)
    text(c, 'Kutxa Zero', 60, 116, 58, 780)
    c.fillStyle = '#e8c878'
    c.beginPath()
    c.roundRect(64, 212, 132, 100, 18)
    c.fill()
    text(c, '0000 0000 0000 0000', 60, 428, 62, 560)
    text(c, 'ANE ETXEBERRIA', 60, 560, 38, 560)
    text(c, '00/00', 790, 560, 38, 560)
  }) as Draw,
}

export async function scan(name: ScanName, title: string, role: 'front' | 'back', isMasked = false): Promise<FileAttachment> {
  const canvas = paint(SCANS[name], Object.keys(SCANS).indexOf(name) + 1)
  return saveFile(await toJpeg(canvas), { name: `${title} (${role === 'front' ? 'por delante' : 'por detrás'})`, role, isScan: true, ...(isMasked ? { isMasked } : {}) })
}
