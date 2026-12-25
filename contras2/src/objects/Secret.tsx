/** Cifras y símbolos en otro color: así no se confunden 0/O ni 1/l al teclearla a mano. */
export function Secret({ value }: { value: string }) {
  const size = value.length <= 18 ? 'is-short' : value.length <= 40 ? 'is-medium' : 'is-long'
  const parts = value.match(/\p{L}+|\p{N}+|[^\p{L}\p{N}]+/gu) ?? [value]
  return (
    <span className={`c2-secret ${size}`}>
      {parts.map((part, index) => (
        <span key={index} className={/^\p{N}/u.test(part) ? 'is-digit' : /^\p{L}/u.test(part) ? undefined : 'is-symbol'}>
          {part}
        </span>
      ))}
    </span>
  )
}
