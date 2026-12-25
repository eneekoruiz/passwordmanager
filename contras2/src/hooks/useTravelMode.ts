import { useState } from 'react'

const KEY = 'contras.travelMode'

/** Modo viaje: lo marcado como sensible desaparece hasta poner la contraseña maestra. Dura lo que la pestaña, como en la v1. */
export function useTravelMode() {
  const [isOn, setIsOn] = useState(() => window.sessionStorage.getItem(KEY) === '1')
  return {
    isOn,
    start: () => {
      window.sessionStorage.setItem(KEY, '1')
      setIsOn(true)
    },
    stop: () => {
      window.sessionStorage.removeItem(KEY)
      setIsOn(false)
    },
  }
}

export type TravelMode = ReturnType<typeof useTravelMode>
