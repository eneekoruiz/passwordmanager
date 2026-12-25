/** Entrega un archivo hecho aquí mismo. */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  // En algunos móviles la descarga empieza un poco después de pulsar.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
