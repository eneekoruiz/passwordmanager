import { useEffect, useMemo, useRef, type CSSProperties } from 'react'
import { createPlatform } from '../../../src/utils/identity'
import { followMotion } from '../hooks/motion'
import { AccountFront, useSkin } from '../objects/AccountCard'

const SAMPLES = [
  ['Airbnb', 'ane.etxe'],
  ['Glovo', 'ane.etxe'],
  ['Spotify', 'anetxu'],
  ['Dropbox', 'ane.etxe'],
  ['Duolingo', 'anetxu'],
  ['Twitch', 'anetxu_'],
]

/**
 * Una baraja de tarjetas de mentira que se reparte sola: es lo que hace la cartera, sin explicarlo.
 * Mientras se escribe una contraseña se da la vuelta, para no mirar.
 */
export function Deck({ isTurned, isBusy }: { isTurned: boolean; isBusy: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const accounts = useMemo(
    () =>
      SAMPLES.map(([name, handle]) => {
        const platform = createPlatform(name, { id: name, username: handle, fullName: 'Ane Etxeberria', accessMethods: [{ id: name, type: 'PASSWORD', password: 'Txori#Beltza-2048-Itsaso' }] })
        return { id: name, identityId: '', identityEmail: '', platform, name, email: null, handle }
      }),
    [],
  )

  useEffect(() => {
    const lean = (x: number, y: number) => {
      ref.current?.style.setProperty('--lx', x.toFixed(3))
      ref.current?.style.setProperty('--ly', y.toFixed(3))
    }
    const follow = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') lean(event.clientX / window.innerWidth, event.clientY / window.innerHeight)
    }
    window.addEventListener('pointermove', follow, { passive: true })
    const stop = followMotion(lean)
    return () => {
      window.removeEventListener('pointermove', follow)
      stop()
    }
  }, [])

  return (
    <div ref={ref} className={`c2-deck ${isTurned ? 'is-turned' : ''} ${isBusy ? 'is-busy' : ''}`} style={{ '--n': accounts.length } as CSSProperties} aria-hidden="true">
      <div>
        {accounts.map((account, index) => (
          <div key={account.id} style={{ '--i': index } as CSSProperties}>
            <div>
              <div className="c2-side">
                <div className="c2-object">
                  <AccountFront account={account} isLit={false} />
                </div>
              </div>
              <Back name={account.name} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Back({ name }: { name: string }) {
  return (
    <div className="c2-side is-back is-plastic" style={useSkin(name).style}>
      <span className="c2-stripe" />
    </div>
  )
}
