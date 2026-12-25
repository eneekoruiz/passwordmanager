/** El grano del plástico y del papel: un cuadrito de ruido que se repite. Se calcula una vez, al arrancar. */
export function printGrain() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')
  if (!context) return
  const noise = context.createImageData(128, 128)
  for (let i = 0; i < noise.data.length; i += 4) {
    const value = Math.random()
    noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = value > 0.5 ? 255 : 0
    noise.data[i + 3] = Math.abs(value - 0.5) * 26
  }
  context.putImageData(noise, 0, 0)
  document.documentElement.style.setProperty('--c2-grain', `url(${canvas.toDataURL()}) 0 0 / 64px`)
}
