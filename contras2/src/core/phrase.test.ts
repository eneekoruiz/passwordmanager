import { expect, it } from 'vitest'
import { evaluatePassword } from '../../../src/utils/security'
import { makePhrase } from './phrase'

it('se puede pronunciar, no se repite y no cuenta como débil', () => {
  const made = Array.from({ length: 200 }, () => makePhrase(4))
  expect(new Set(made).size).toBe(200)
  for (const phrase of made) {
    expect(phrase).toMatch(/^[A-Z][a-z]+(-[a-z]+){3}-\d\d$/)
    expect(evaluatePassword(phrase).isWeak).toBe(false)
  }
})
