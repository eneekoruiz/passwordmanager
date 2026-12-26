import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { MinusIcon, PlusIcon } from '../ui/icons'
import { guess, upright, type Point, type Quad } from '../../../src/core/scan/detect'
import { searchPhoto } from '../../../src/core/scan/source'

interface CropStepProps {
  photo: HTMLCanvasElement
  /** Solo se busca una: el dorso, o el DNI que renueva a otro. */
  isSingle: boolean
  onCut: (quads: Quad[]) => void
  onRetry: () => void
}

const LOUPE = 116
const ZOOM = 2.4

/** La foto con lo que se ha encontrado. Las esquinas se pueden mover. */
export function CropStep({ photo, isSingle, onCut, onRetry }: CropStepProps) {
  const [quads, setQuads] = useState<Quad[] | null>(null)
  const [isGuess, setIsGuess] = useState(false)
  const [active, setActive] = useState(0)
  const [grabbed, setGrabbed] = useState<number | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })

  useEffect(() => {
    // Un respiro para que se vea la foto antes de ponerse a buscar.
    const timer = window.setTimeout(() => {
      const found = searchPhoto(photo)
      const middle = (quad: Quad) => Math.hypot(quad.reduce((sum, { x }) => sum + x, 0) / 4 - photo.width / 2, quad.reduce((sum, { y }) => sum + y, 0) / 4 - photo.height / 2)
      setQuads(isSingle ? [[...found.quads].sort((a, b) => middle(a) - middle(b))[0]] : found.quads)
      setIsGuess(found.isGuess)
      setActive(0)
    }, 60)
    return () => window.clearTimeout(timer)
  }, [photo, isSingle])

  useLayoutEffect(() => {
    const node = frame.current
    if (!node) return
    const observer = new ResizeObserver(() => setBox({ width: node.clientWidth, height: node.clientHeight }))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const scale = Math.min(box.width / photo.width, box.height / photo.height) || 0
  const [width, height] = [photo.width * scale, photo.height * scale]

  const move = (event: PointerEvent) => {
    if (grabbed === null || !quads) return
    const area = event.currentTarget.getBoundingClientRect()
    const point: Point = {
      x: Math.min(photo.width, Math.max(0, (event.clientX - area.left) / scale)),
      y: Math.min(photo.height, Math.max(0, (event.clientY - area.top) / scale)),
    }
    setQuads(quads.map((quad, index) => (index === active ? (quad.map((corner, at) => (at === grabbed ? point : corner)) as Quad) : quad)))
  }
  const release = () => {
    if (grabbed === null) return
    setGrabbed(null)
    setQuads((all) => all?.map((quad, index) => (index === active ? upright(quad) : quad)) ?? null)
  }

  const count = quads?.length ?? 0
  const said = !quads
    ? 'Buscando tarjetas…'
    : isGuess
      ? 'No veo los bordes. Lleva las esquinas a los de la tarjeta.'
      : count === 1
        ? 'Si algún borde no cae bien, mueve la esquina.'
        : `He encontrado ${count}. Toca una para ajustarla.`

  return (
    <div className="c2-crop">
      <p className="c2-scan-text" role="status">
        {said}
      </p>
      <div ref={frame} className="c2-crop-frame">
        <div className={`c2-crop-photo${quads ? '' : ' is-looking'}`} style={{ width, height }} onPointerMove={move} onPointerUp={release} onPointerCancel={release}>
          <Photo photo={photo} width={width} height={height} />
          {quads && scale > 0 && (
            <svg viewBox={`0 0 ${width} ${height}`}>
              <path
                className="c2-crop-dim"
                fillRule="evenodd"
                d={`M0 0H${width}V${height}H0Z ${quads.map((quad) => `M${quad.map(({ x, y }) => `${x * scale} ${y * scale}`).join('L')}Z`).join(' ')}`}
              />
              {quads.map((quad, index) => (
                <polygon
                  key={index}
                  className={index === active ? 'is-active' : undefined}
                  points={quad.map(({ x, y }) => `${x * scale},${y * scale}`).join(' ')}
                  onPointerDown={() => setActive(index)}
                />
              ))}
            </svg>
          )}
          {quads?.[active] &&
            scale > 0 &&
            quads[active].map(({ x, y }, index) => (
              <button
                key={index}
                type="button"
                className="c2-corner"
                style={{ left: x * scale, top: y * scale }}
                aria-label={`Esquina ${index + 1}. Muévela con las flechas`}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId)
                  setGrabbed(index)
                }}
                onKeyDown={(event) => {
                  const step = photo.width / 200
                  const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key]
                  if (!by) return
                  event.preventDefault()
                  setQuads(quads.map((quad, at) => (at === active ? (quad.map((corner, i) => (i === index ? { x: corner.x + by[0], y: corner.y + by[1] } : corner)) as Quad) : quad)))
                }}
              />
            ))}
          {grabbed !== null && quads && <Loupe photo={photo} at={quads[active][grabbed]} scale={scale} width={width} />}
        </div>
      </div>
      {!isSingle && quads && (
        <div className="c2-pills is-centered">
          <button
            type="button"
            className="c2-pill"
            onClick={() => {
              setQuads([...quads, guess(photo.width, photo.height)])
              setActive(quads.length)
            }}
          >
            <PlusIcon />
            Marcar otra
          </button>
          {count > 1 && (
            <button
              type="button"
              className="c2-pill"
              onClick={() => {
                setQuads(quads.filter((_, index) => index !== active))
                setActive(0)
              }}
            >
              <MinusIcon />
              Quitar esta
            </button>
          )}
        </div>
      )}
      <div className="c2-buttons is-row">
        <button type="button" className="c2-plain" onClick={onRetry}>
          Otra foto
        </button>
        <button type="button" className="c2-main" disabled={!quads} onClick={() => quads && onCut(quads.map(upright))}>
          {count > 1 ? `Recortar las ${count}` : 'Recortar'}
        </button>
      </div>
    </div>
  )
}

function Photo({ photo, width, height }: { photo: HTMLCanvasElement; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas || !width) return
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const context = canvas.getContext('2d')
    if (!context) return
    context.imageSmoothingQuality = 'high'
    context.drawImage(photo, 0, 0, canvas.width, canvas.height)
  }, [photo, width, height])
  return <canvas ref={ref} style={{ width, height }} aria-hidden="true" />
}

/** El dedo tapa justo la esquina que se mueve: se enseña ampliada al lado. */
function Loupe({ photo, at, scale, width }: { photo: HTMLCanvasElement; at: Point; scale: number; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const isLeft = useMemo(() => at.x * scale > width / 2, [at.x, scale, width])
  useLayoutEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const side = LOUPE / (scale * ZOOM)
    context.fillStyle = '#000'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(photo, at.x - side / 2, at.y - side / 2, side, side, 0, 0, canvas.width, canvas.height)
    context.strokeStyle = '#fff'
    context.lineWidth = 3
    const middle = canvas.width / 2
    context.beginPath()
    context.moveTo(middle - 22, middle)
    context.lineTo(middle + 22, middle)
    context.moveTo(middle, middle - 22)
    context.lineTo(middle, middle + 22)
    context.stroke()
  }, [photo, at, scale])
  return <canvas ref={ref} width={LOUPE * 2} height={LOUPE * 2} className={`c2-loupe ${isLeft ? 'is-left' : 'is-right'}`} aria-hidden="true" />
}
