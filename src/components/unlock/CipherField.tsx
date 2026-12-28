import { useEffect, useRef } from 'react'

/** Lo que hay escrito debajo. Todo inventado: solo se lee por donde pasa la luz. */
const NOTES: [name: string, secret: string][] = [
  ['Spotify', 'tortilla.con.cebolla'],
  ['Wifi de casa', 'Zubi-77-mar'],
  ['Netflix', 'palomitas-2-domingo'],
  ['Renfe', 'ventanilla-siempre'],
  ['GitHub', 'commit-y-a-cenar'],
  ['Correo', 'bruma.faro.cobre.9'],
  ['Figma', 'medio-pixel-mas'],
  ['Gimnasio', 'taquilla 214'],
  ['Steam', 'una-partida-mas'],
  ['Airbnb', 'cerca-del-mar'],
  ['Seguro', 'POL-88213-AE'],
  ['Biblioteca', 'devolver-el-martes'],
]
const GLYPHS = 'abcdefghjkmnpqrstuvwxyz0123456789ABCDEFGHJKLMNPQRSTUVWXYZ+/=#$%&*<>'
const FONT = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace'
const NAME = 1
const SECRET = 2

const pick = () => GLYPHS[(Math.random() * GLYPHS.length) | 0]

/**
 * Un campo de texto cifrado con una luz que lo va descifrando. La luz pasea sola
 * o sigue al ratón o al dedo; con `isCovered` (al escribir la contraseña) se apaga.
 */
export function CipherField({ isCovered = false, isBusy = false }: { isCovered?: boolean; isBusy?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const state = useRef({ isCovered, isBusy })
  useEffect(() => {
    state.current = { isCovered, isBusy }
  }, [isCovered, isBusy])

  useEffect(() => {
    const node = canvas.current
    const context = node?.getContext('2d')
    if (!node || !context) return
    const base = document.createElement('canvas')
    const ink = base.getContext('2d')
    if (!ink) return

    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    let width = 0
    let height = 0
    let columns = 0
    let rows = 0
    let cell = { width: 9, height: 25, size: 14 }
    let plain: string[] = []
    let kinds = new Uint8Array(0)
    let colors = { cipher: '', secret: '', name: '', glow: '' }
    const light = { x: 0, y: 0, radius: 0 }
    let pointer: { x: number; y: number; at: number } | null = null
    let frame = 0
    let last = 0
    let isSeen = true

    const drawCipher = (index: number) => {
      const x = (index % columns) * cell.width
      const y = Math.floor(index / columns) * cell.height
      ink.clearRect(x, y, cell.width, cell.height)
      ink.fillText(pick(), x + cell.width / 2, y + cell.height / 2)
    }

    const write = () => {
      plain = new Array(columns * rows).fill('')
      kinds = new Uint8Array(columns * rows)
      let next = 0
      for (let row = 0; row < rows; row++) {
        let column = -((row * 11) % 17)
        while (column < columns) {
          const [name, secret] = NOTES[next++ % NOTES.length]
          const text = `${name}  ${secret}`
          for (let i = 0; i < text.length; i++) {
            const at = column + i
            if (at < 0 || at >= columns || text[i] === ' ') continue
            plain[row * columns + at] = text[i]
            kinds[row * columns + at] = i < name.length ? NAME : SECRET
          }
          column += text.length + 4 + ((row + next) % 4)
        }
        next += 5
      }
    }

    const layout = () => {
      const box = node.getBoundingClientRect()
      if (!box.width || !box.height) return
      width = box.width
      height = box.height
      const isWide = width > 820
      cell = isWide ? { width: 10.6, height: 31, size: 16.5 } : { width: 9.2, height: 27, size: 14.5 }
      columns = Math.ceil(width / cell.width)
      rows = Math.ceil(height / cell.height)
      for (const layer of [node, base]) {
        layer.width = Math.round(width * ratio)
        layer.height = Math.round(height * ratio)
      }
      const style = getComputedStyle(node)
      colors = {
        cipher: style.getPropertyValue('--cipher').trim(),
        secret: style.getPropertyValue('--secret').trim(),
        name: style.getPropertyValue('--name').trim(),
        glow: style.getPropertyValue('--glow').trim(),
      }
      for (const layer of [context, ink]) {
        layer.setTransform(ratio, 0, 0, ratio, 0, 0)
        layer.textAlign = 'center'
        layer.textBaseline = 'middle'
      }
      ink.font = `500 ${cell.size}px ${FONT}`
      ink.fillStyle = colors.cipher
      write()
      for (let i = 0; i < columns * rows; i++) drawCipher(i)
      if (!light.radius) Object.assign(light, { x: width * 0.5, y: height * 0.22 })
      draw(0)
    }

    const draw = (time: number) => {
      context.clearRect(0, 0, width, height)
      context.drawImage(base, 0, 0, width, height)
      const { x, y, radius } = light
      if (radius < 2) return
      const reach = radius * 1.12

      context.globalCompositeOperation = 'destination-out'
      const hole = context.createRadialGradient(x, y, radius * 0.62, x, y, reach)
      hole.addColorStop(0, '#000')
      hole.addColorStop(1, 'transparent')
      context.fillStyle = hole
      context.fillRect(x - reach, y - reach, reach * 2, reach * 2)
      context.globalCompositeOperation = 'source-over'

      const glow = context.createRadialGradient(x, y, 0, x, y, radius * 1.7)
      glow.addColorStop(0, colors.glow)
      glow.addColorStop(1, 'transparent')
      context.fillStyle = glow
      context.fillRect(x - radius * 1.7, y - radius * 1.7, radius * 3.4, radius * 3.4)

      for (let row = Math.max(0, Math.floor((y - reach) / cell.height)); row <= Math.min(rows - 1, Math.floor((y + reach) / cell.height)); row++) {
        for (let column = Math.max(0, Math.floor((x - reach) / cell.width)); column <= Math.min(columns - 1, Math.floor((x + reach) / cell.width)); column++) {
          const index = row * columns + column
          if (!plain[index]) continue
          const left = (column + 0.5) * cell.width
          const top = (row + 0.5) * cell.height
          const far = Math.hypot(left - x, top - y) / radius
          if (far > 1.1) continue
          // En el borde aún dudan: cada letra parpadea entre lo cifrado y lo que pone.
          const isSettled = far < 0.8 || Math.sin(index * 12.9 + Math.floor(time / 90) * 7.7) > (far - 0.8) * 5 - 0.6
          context.globalAlpha = Math.min(1, Math.max(0, (1.1 - far) * 3.4))
          context.font = `${kinds[index] === NAME ? 700 : 500} ${cell.size}px ${FONT}`
          context.fillStyle = kinds[index] === NAME ? colors.name : colors.secret
          context.fillText(isSettled ? plain[index] : pick(), left, top)
        }
      }
      context.globalAlpha = 1
    }

    const tick = (time: number) => {
      frame = requestAnimationFrame(tick)
      if (time - last < 15) return
      const step = Math.min(64, time - last)
      last = time
      const now = state.current
      const changes = Math.ceil(columns * rows * (now.isBusy ? 0.05 : 0.004) * (step / 16))
      for (let i = 0; i < changes; i++) drawCipher((Math.random() * columns * rows) | 0)

      const isLed = pointer !== null && time - pointer.at < 2600
      const seconds = time / 1000
      const target = isLed && pointer
        ? pointer
        : node.clientWidth > 820
          ? { x: width * (0.7 + 0.17 * Math.sin(seconds * 0.37)), y: height * (0.5 + 0.27 * Math.sin(seconds * 0.53 + 1)) }
          : { x: width * (0.5 + 0.2 * Math.sin(seconds * 0.42)), y: height * (0.225 + 0.055 * Math.sin(seconds * 0.6 + 1)) }
      const ease = 1 - Math.exp(-step / (isLed ? 90 : 420))
      light.x += (target.x - light.x) * ease
      light.y += (target.y - light.y) * ease
      const wanted = now.isCovered ? 0 : Math.min(215, Math.max(128, width * 0.16))
      light.radius += (wanted - light.radius) * (1 - Math.exp(-step / (now.isCovered ? 130 : 300)))
      draw(time)
    }

    const start = () => {
      cancelAnimationFrame(frame)
      if (isStill || document.hidden || !isSeen) return
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }
    const follow = (event: PointerEvent) => {
      // Encima de los botones no hay nada que descifrar: la luz sigue a lo suyo.
      if (event.target instanceof Element && event.target.closest('.unlock-column')) return
      const box = node.getBoundingClientRect()
      const y = event.clientY - box.top
      if (y < 0 || y > box.height) return
      pointer = { x: event.clientX - box.left, y, at: performance.now() }
    }

    layout()
    if (isStill) {
      Object.assign(light, { x: width * (width > 820 ? 0.72 : 0.5), y: height * (width > 820 ? 0.46 : 0.23), radius: Math.max(128, width * 0.15) })
      draw(0)
    } else start()

    const resizing = new ResizeObserver(layout)
    resizing.observe(node)
    // El tema puede cambiar con la pantalla abierta: hay que volver a leer sus colores.
    const theming = new MutationObserver(layout)
    theming.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    const seeing = new IntersectionObserver(([entry]) => {
      isSeen = entry.isIntersecting
      start()
    })
    seeing.observe(node)
    document.addEventListener('visibilitychange', start)
    window.addEventListener('pointermove', follow, { passive: true })
    window.addEventListener('pointerdown', follow, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      resizing.disconnect()
      theming.disconnect()
      seeing.disconnect()
      document.removeEventListener('visibilitychange', start)
      window.removeEventListener('pointermove', follow)
      window.removeEventListener('pointerdown', follow)
    }
  }, [])

  return <canvas ref={canvas} className="unlock-field" data-covered={isCovered} aria-hidden="true" />
}
