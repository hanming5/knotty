import { describe, expect, it } from 'vitest'
import { sheetLabels, sheetNumber } from './sheetLabels'

describe('sheetLabels', () => {
  it('shows the name and the size when the piece has room for both', () => {
    expect(sheetLabels(1800, 400, 'Costado izquierdo', '1800 × 400')).toEqual({ name: 136, size: 90 })
  })

  it('hides a name longer than its piece but keeps the size', () => {
    expect(sheetLabels(400, 300, 'Puerta de la columna 2', '400 × 300')).toEqual({ name: null, size: 65 })
  })

  it('shows nothing on a piece too narrow or too short for a line', () => {
    expect(sheetLabels(120, 600, 'Divisor', '600 × 120')).toEqual({ name: null, size: null })
    expect(sheetLabels(900, 90, 'Zoclo', '900 × 90')).toEqual({ name: null, size: null })
  })
})

describe('sheetNumber', () => {
  it('puts the number on a strip too short for a line, and turns it on one that stands up', () => {
    expect(sheetNumber(900, 90, '7.')).toEqual({ fontSize: 62, turned: false })
    expect(sheetNumber(120, 600, '12.')).toEqual({ fontSize: 84, turned: true })
  })

  it('gives up only on a sliver', () => {
    expect(sheetNumber(900, 30, '7.')).toBeNull()
  })
})
