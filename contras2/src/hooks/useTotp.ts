import { useEffect, useMemo, useState } from 'react'
import * as OTPAuth from 'otpauth'

export interface TotpState {
  code: string
  secondsLeft: number
}

/** Código 2FA vivo. Devuelve null si no hay secreto o no es válido. */
export function useTotp(secret: string | null): TotpState | null {
  const totp = useMemo(() => {
    if (!secret) return null
    try {
      return new OTPAuth.TOTP({
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(secret.replace(/\s+/g, '').toUpperCase()),
      })
    } catch {
      return null
    }
  }, [secret])

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!totp) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [totp])

  if (!totp) return null
  return { code: totp.generate({ timestamp: now }), secondsLeft: 30 - (Math.floor(now / 1000) % 30) }
}
