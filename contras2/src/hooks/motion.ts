/*
 * La luz sigue al móvil: al moverlo, el grabado brilla por un lado o por otro, como en una tarjeta de verdad.
 * En Android funciona sola; en iPhone hay que darle permiso, y se pide desde los ajustes.
 */
const KEY = 'contras2.motion'
/** Grados que hay que inclinarlo para que la luz vaya de una punta a la otra. */
const REACH = 26

type Sensor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> }
const sensor = () => (typeof DeviceOrientationEvent === 'undefined' ? null : (DeviceOrientationEvent as Sensor))
/** Solo el iPhone y el iPad preguntan; otros navegadores tienen la función, pero ya vienen con el permiso dado. */
const isApple = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const asks = () => isApple && Boolean(sensor()?.requestPermission)

/** Solo tiene sentido en algo que se coge con la mano. */
export const hasMotion = () => Boolean(sensor()) && navigator.maxTouchPoints > 0
export const isMotionOn = () => hasMotion() && (window.localStorage.getItem(KEY) ?? String(!asks())) === 'true'

/** Hay que llamarla desde un toque: es lo único que admite el iPhone. */
export async function turnMotion(isOn: boolean): Promise<boolean> {
  const isAllowed = !isOn || !asks() || (await sensor()!.requestPermission!().catch(() => 'denied')) === 'granted'
  window.localStorage.setItem(KEY, String(isOn && isAllowed))
  return isAllowed
}

/** Al abrir una tarjeta, por si el iPhone ha olvidado el permiso desde la última vez. */
export function wakeMotion() {
  if (asks() && isMotionOn()) void sensor()!.requestPermission!().catch(() => {})
}

/** Avisa de hacia dónde cae la luz, de 0 a 1 a lo ancho y a lo alto. */
export function followMotion(onLight: (x: number, y: number) => void): () => void {
  if (!isMotionOn()) return () => {}
  let rest: { x: number; y: number } | null = null
  let now = { x: 0.2, y: 0.2 }
  const listen = ({ beta, gamma }: DeviceOrientationEvent) => {
    if (beta === null || gamma === null) return
    // Como lo tenga cogido es el centro, y si cambia de postura el centro le va detrás poco a poco.
    rest = rest ? { x: rest.x + (gamma - rest.x) * 0.012, y: rest.y + (beta - rest.y) * 0.012 } : { x: gamma, y: beta }
    const to = { x: 0.5 + (gamma - rest.x) / REACH, y: 0.4 + (beta - rest.y) / REACH }
    now = { x: now.x + (Math.min(1.1, Math.max(-0.1, to.x)) - now.x) * 0.16, y: now.y + (Math.min(1.1, Math.max(-0.1, to.y)) - now.y) * 0.16 }
    onLight(now.x, now.y)
  }
  window.addEventListener('deviceorientation', listen)
  return () => window.removeEventListener('deviceorientation', listen)
}
