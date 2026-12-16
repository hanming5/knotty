import { describe, expect, it } from 'vitest'
import { analyze } from '../checks/analysis'
import { testCatalog } from '../furniture/fixtures/catalog.test-util'
import { buildCabinet, DEFAULT_CONSTRUCTION, type CabinetPlan } from '../furniture/modules/cabinet'
import { profileFit } from '../materials/edgeProfiles'
import { edgeNeighbours, profiledEdges, withPieceProfiles } from './edges'
import { exampleDesign } from '../furniture/examples'
import { testReferences } from '../furniture/fixtures/references.test-util'
import type { Geometry } from './resolve'
import type { Design, Piece } from './schema'

const plan = (top: CabinetPlan['construction']['top']): CabinetPlan => ({
  kind: 'cabinet',
  name: 'Aparador',
  dimensions: { width: 1200, height: 800, depth: 400 },
  material: 'T18',
  base: 'floor',
  legHeight: 150,
  wallMounted: false,
  construction: { ...DEFAULT_CONSTRUCTION, top },
  columns: [{ width: 1, cells: [{ height: 1, content: 'open', shelves: 1, doors: null }] }],
})

function built(top: CabinetPlan['construction']['top']) {
  const design = buildCabinet(plan(top), testCatalog).design
  const a = analyze(design, testCatalog)
  if (!a.valid) throw new Error(a.errors.map((e) => e.message).join('\n'))
  return { design, geo: a.geo }
}

const against = (top: CabinetPlan['construction']['top'], piece: string) => Object.fromEntries(edgeNeighbours(built(top).design, built(top).geo, piece).map((n) => [n.edge, n.against]))

describe('edges against another piece', () => {
  it('a top over the sides shows its front and both ends; its back rests on the back panel', () => {
    expect(against('over', 'top')).toEqual({ front: null, left: null, right: null, back: 'back' })
  })

  it('a top between the sides shows only its front', () => {
    expect(against('between', 'top')).toEqual({ front: null, left: 'side-left', right: 'side-right', back: 'back' })
  })

  it('a side shows its front and its top when the top sits between them', () => {
    expect(against('between', 'side-left')).toEqual({ front: null, top: null, bottom: null, back: 'back' })
  })
})

describe('edges only partly covered', () => {
  // KC-LIB-03: overlay doors cover only the lower part of the sides; above them the front edges are seen, and doors open anyway.
  it('a side with doors over its lower part still shows its front edge', () => {
    const base = testReferences.home().find((b) => b.code === 'KC-LIB-03')!
    const { design } = exampleDesign(base, testCatalog)
    const { geo } = analyze(design, testCatalog)
    const side = design.pieces.find((p) => p.role === 'side' && p.normal === 'x')!
    const front = edgeNeighbours(design, geo!, side.id).find((n) => n.edge === 'front')
    expect(front).toEqual({ edge: 'front', against: null })
  })

  // Two boxes standing side by side on the x axis: the tall one's right edge (along y) meets a short one.
  const pair = (shortHeight: number) => {
    const piece = (id: string) => ({ id, normal: 'z', role: 'side' }) as Piece
    const design = { pieces: [piece('tall'), piece('short')] } as unknown as Design
    const boxes = new Map([
      ['tall', { x0: 0, x1: 300, y0: 0, y1: 1000, z0: 0, z1: 18 }],
      ['short', { x0: 300, x1: 600, y0: 0, y1: shortHeight, z0: 0, z1: 18 }],
    ])
    return edgeNeighbours(design, { boxes } as unknown as Geometry, 'tall').find((n) => n.edge === 'right')!.against
  }

  it('is seen while a strip of it is left uncovered, and hidden once nearly all of it is covered', () => {
    expect(pair(400)).toBeNull()
    expect(pair(940)).toBeNull()
    expect(pair(950)).toBe('short')
    expect(pair(1000)).toBe('short')
  })
})

describe('profiled edges', () => {
  it('lists what the person chose on free edges with their length, and drops one that rests on another piece (the top stops at the 6 mm back)', () => {
    const { design, geo } = built('over')
    const profiled = withPieceProfiles(design, 'top', [
      { edge: 'front', profile: 'roundover-3' },
      { edge: 'left', profile: 'roundover-3' },
      { edge: 'back', profile: 'roundover-3' },
    ])
    expect(profiledEdges(profiled, geo)).toEqual([{ piece: 'top', edges: ['front', 'left'], profile: 'roundover-3', length: 1200 + (400 - 6) }])
  })

  it('a router profile does not fit without a router, and no radius fits past half the board', () => {
    expect(profileFit('roundover-6', 2, 18)).toEqual({ ok: false, reason: 'router' })
    expect(profileFit('roundover-6', 3, 18)).toEqual({ ok: true })
    expect(profileFit('roundover-3', 1, 18)).toEqual({ ok: true })
    expect(profileFit('roundover-6', 3, 6)).toEqual({ ok: false, reason: 'thin', minThickness: 12 })
    expect(profileFit('chamfer', 1, 3)).toEqual({ ok: true })
  })
})
