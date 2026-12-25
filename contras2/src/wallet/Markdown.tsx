import type { ReactNode } from 'react'

/** Lo justo para una nota: títulos, listas, casillas, negrita, código y enlaces. Nunca mete HTML. */
export function Markdown({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, index) => {
        const title = /^\s*#{1,6}\s+(.*)/.exec(line)
        if (title) return <h3 key={index}>{inline(title[1])}</h3>
        const box = /^(\s*)[-*]\s+\[([ x])\]\s+(.*)/i.exec(line)
        if (box) return <Item key={index} indent={box[1]} mark={box[2] === ' ' ? '☐' : '☑'} text={box[3]} />
        const item = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)/.exec(line)
        if (item) return <Item key={index} indent={item[1]} mark={item[2] ? `${item[2]}.` : '•'} text={item[3]} />
        return <p key={index}>{inline(line) || '\u00a0'}</p>
      })}
    </>
  )
}

function Item({ indent, mark, text }: { indent: string; mark: string; text: string }) {
  return (
    <p className="is-item" style={{ paddingLeft: `${1.5 + Math.min(4, Math.floor(indent.length / 2)) * 1.2}em` }}>
      <span aria-hidden={mark === '•' ? true : undefined}>{mark}</span>
      {inline(text)}
    </p>
  )
}

function inline(text: string): ReactNode[] | string {
  if (!/[*`]|https?:/.test(text)) return text
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)]+)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={index}>{part.slice(1, -1)}</code>
    if (/^https?:\/\//.test(part))
      return (
        <a key={index} href={part} target="_blank" rel="noopener noreferrer">
          {part}
        </a>
      )
    return part
  })
}
