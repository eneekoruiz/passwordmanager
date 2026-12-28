import { useLayoutEffect, useRef } from 'react'

const GLYPHS = 'abcdefghkmnpqrstuvxyz0123456789#$%&*<>'

/** Un titular que llega cifrado y se va aclarando letra a letra. Su hueco es el definitivo desde el principio. */
export function Deciphered({ text }: { text: string }) {
  const line = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const letters = [...(line.current?.querySelectorAll<HTMLElement>('[data-letter]') ?? [])]
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const scramble = (letter: HTMLElement) => letter.setAttribute('data-hidden', GLYPHS[(Math.random() * GLYPHS.length) | 0])
    letters.forEach(scramble)
    const began = performance.now()
    let frame = 0
    let last = 0
    const tick = (time: number) => {
      const elapsed = time - began
      const isNew = time - last > 55
      if (isNew) last = time
      let isDone = true
      letters.forEach((letter, index) => {
        if (elapsed > 240 + index * 38) return letter.removeAttribute('data-hidden')
        isDone = false
        if (isNew) scramble(letter)
      })
      if (!isDone) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      letters.forEach((letter) => letter.removeAttribute('data-hidden'))
    }
  }, [text])

  return (
    <>
      <span className="sr-only">{text}</span>
      <span ref={line} aria-hidden="true" className="unlock-deciphered">
        {text.split(' ').map((word, index) => (
          <span key={`${word}${index}`}>
            {[...word].map((letter, position) => (
              <b key={position} data-letter="">
                {letter}
              </b>
            ))}{' '}
          </span>
        ))}
      </span>
    </>
  )
}
