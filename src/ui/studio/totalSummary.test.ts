import { describe, expect, it } from 'vitest'
import { costParts, finishCounted, totalCovers } from './totalSummary'
import { analyze } from '../../domain/checks/analysis'
import { estimatePurchase } from '../../domain/estimate/purchase'
import { exampleBookcase } from '../../domain/furniture/fixtures/bookcase'
import { testCatalog } from '../../domain/furniture/fixtures/catalog.test-util'

describe('finishCounted', () => {
  it('counts a finish whose containers all have a price', () => {
    expect(finishCounted([240, 95])).toBe(true)
  })

  it('does not count a finish with a container that has no price', () => {
    expect(finishCounted([240, null])).toBe(false)
  })

  it('does not count a finish with nothing to buy', () => {
    expect(finishCounted([])).toBe(false)
  })
})

describe('totalCovers', () => {
  it('names the finish only when it is in the total', () => {
    expect(totalCovers({ sheets: 3, onlyPlywood: true, withBanding: true, withFinish: true })).toBe('3 hojas de triplay, herrajes, cubrecanto y acabado.')
    expect(totalCovers({ sheets: 3, onlyPlywood: true, withBanding: true, withFinish: false })).toBe('3 hojas de triplay, herrajes y cubrecanto.')
  })

  it('leaves the edge banding out when the piece buys none', () => {
    expect(totalCovers({ sheets: 2, onlyPlywood: true, withBanding: false, withFinish: false })).toBe('2 hojas de triplay y herrajes.')
    expect(totalCovers({ sheets: 2, onlyPlywood: true, withBanding: false, withFinish: true })).toBe('2 hojas de triplay, herrajes y acabado.')
  })

  it('says one sheet in the singular', () => {
    expect(totalCovers({ sheets: 1, onlyPlywood: true, withBanding: true, withFinish: false })).toBe('1 hoja de triplay, herrajes y cubrecanto.')
    expect(totalCovers({ sheets: 1, onlyPlywood: false, withBanding: true, withFinish: false })).toBe('1 tablero, herrajes y cubrecanto.')
  })

  it('does not call the sheets plywood when some are not', () => {
    expect(totalCovers({ sheets: 4, onlyPlywood: false, withBanding: true, withFinish: false })).toBe('4 tableros, herrajes y cubrecanto.')
  })
})

describe('costParts', () => {
  const geo = analyze(exampleBookcase, testCatalog).geo!

  it('splits the total into the parts it adds up, which sum to it', () => {
    const purchase = estimatePurchase(exampleBookcase, geo, testCatalog)
    const parts = costParts(purchase, 'Hojas de triplay')
    expect(parts[0].label).toBe('Hojas de triplay')
    expect(parts.reduce((s, p) => s + (p.cost ?? 0), 0)).toBeCloseTo(purchase.cost.total, 0)
  })

  it('says a part has no price instead of counting it as nothing, and what its finish buys', () => {
    const oiled = { ...exampleBookcase, finish: 'danish-oil' as const }
    const unpriced = { ...testCatalog, finishes: testCatalog.finishes.map((f) => ({ ...f, price: null })) }
    const finish = costParts(estimatePurchase(oiled, geo, unpriced), 'Hojas de triplay').find((p) => p.label === 'Acabado')!
    expect(finish.cost).toBeNull()
    expect(finish.missing.length).toBeGreaterThan(0)
    expect(finish.detail).toMatch(/^\d+ botes? de [\d.]+ L.* · sin lija ni brochas$/)
  })
})
