import { describe, expect, it } from 'vitest'
import { formatPrice, parsePrice } from './price'

describe('price entry in pesos', () => {
  it('keeps centavos on the unit and subtotal without adding decimals to whole pesos', () => {
    expect(formatPrice(1125.5)).toBe('$1,125.50')
    expect(formatPrice(1125.5 * 2)).toBe('$2,251')
    expect(formatPrice(12.99 * 3)).toBe('$38.97')
  })

  it.each([['$ 1,250.50', 1250.5], ['0', 0], ['  ', null], ['12.90', 12.9]] as const)('reads %s', (text, amount) => {
    expect(parsePrice(text)).toBe(amount)
  })

  it.each(['-1000', '12,50', '1 5', '$', '12,3,4', '1e3', '1.234', '9'.repeat(400)])('refuses %s', (text) => {
    expect(parsePrice(text)).toBeUndefined()
  })
})
