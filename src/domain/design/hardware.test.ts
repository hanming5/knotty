import { describe, expect, it } from 'vitest'
import { analyze } from '../checks/analysis'
import { testCatalog } from '../furniture/fixtures/catalog.test-util'
import { exampleBookcase } from '../furniture/fixtures/bookcase'
import { buildCabinet, DEFAULT_CONSTRUCTION } from '../furniture/modules/cabinet'
import { applyOperations } from '../editing/operations/apply'
import { exampleNightstand } from '../furniture/fixtures/nightstand'
import { estimatePurchase } from '../estimate/purchase'
import { hardwareParts } from './hardware'

describe('hardware to draw', () => {
  it('puts a runner in the gap beside each drawer side, as long as the side', () => {
    const r = applyOperations({ ...exampleBookcase, dimensions: { ...exampleBookcase.dimensions, depth: 500 } }, [
      { op: 'addDrawer', group: 'drawer-1', name: 'Cajón 1', left: 'side-left.x1', right: 'side-right.x0', bottom: 'bottom.y1', top: 'shelf-1.y0', front: 'furniture.z1', back: 'back.z1', material: 'T15', bottomMaterial: 'TR6' },
    ], testCatalog)
    if (!r.ok) throw new Error('no drawer')
    const geo = analyze(r.value.design, testCatalog).geo!
    const runners = hardwareParts(r.value.design, geo.boxes, testCatalog).filter((h) => h.kind === 'runner')
    expect(runners).toHaveLength(2)
    const left = runners[0] as Extract<(typeof runners)[number], { kind: 'runner' }>
    const side = geo.boxes.get('drawer-1-side-left')!
    expect(left.owner).toBe('drawer-1-side-left')
    expect(left.box.x0).toBe(18)
    expect(left.box.x1).toBeCloseTo(side.x0, 5)
    expect([left.box.z0, left.box.z1]).toEqual([side.z0, side.z1])
  })
  it('gives a lid a piano hinge along the strip it turns on, as long as the lid, and one stay under it by a wall; no cups', () => {
    const { design } = buildCabinet(
      { kind: 'cabinet', name: 'Librero de cabecera', dimensions: { width: 650, height: 1000, depth: 300 }, material: 'T18', base: 'floor', legHeight: 150, wallMounted: true, construction: DEFAULT_CONSTRUCTION, columns: [{ width: 1, cells: [{ height: 0.5, content: 'chest', shelves: 1, doors: null }, { height: 0.5, content: 'open', shelves: 0, doors: null }] }] },
      testCatalog,
    )
    const geo = analyze(design, testCatalog).geo!
    const [lid, strip] = [geo.boxes.get('c1-h1-lid')!, geo.boxes.get('c1-sep-1')!]
    const parts = hardwareParts(design, geo.boxes, testCatalog).filter((h) => h.kind === 'piano-hinge' || h.kind === 'stay' || h.kind === 'hinge')
    expect(parts.map((h) => [h.kind, h.owner])).toEqual([['piano-hinge', 'c1-sep-1'], ['stay', 'c1-h1-lid']])
    const [hinge, stay] = parts
    if (hinge.kind !== 'piano-hinge' || stay.kind !== 'stay') throw new Error('not a lid')
    expect([hinge.axis, hinge.length, hinge.center[1], hinge.center[2]]).toEqual(['x', lid.x1 - lid.x0, lid.y1, strip.z1])
    expect(stay.x - lid.x0).toBe(8)
    expect([stay.onLid[0], stay.onWall[0] < lid.y0, stay.onLid[1] > strip.z1]).toEqual([lid.y0, true, true])
  })
  it('draws a closet rod from wall to wall under the board over its cell, and it moves with that board', () => {
    const { design } = buildCabinet(
      { kind: 'cabinet', name: 'Clóset', dimensions: { width: 900, height: 2000, depth: 580 }, material: 'T18', base: 'kick', legHeight: 150, wallMounted: true, construction: DEFAULT_CONSTRUCTION, columns: [{ width: 1, cells: [{ height: 1, content: 'open', shelves: 0, doors: null, rod: true }] }] },
      testCatalog,
    )
    const geo = analyze(design, testCatalog).geo!
    const [left, right, top] = ['side-left', 'side-right', 'top'].map((id) => geo.boxes.get(id)!)
    const rods = hardwareParts(design, geo.boxes, testCatalog).filter((h) => h.kind === 'closet-rod')
    expect(rods).toEqual([{ kind: 'closet-rod', owner: 'top', axis: 'x', length: right.x0 - left.x1, diameter: 25, center: [(left.x1 + right.x0) / 2, top.y0 - 50, (top.z0 + top.z1) / 2] }])
    expect(hardwareParts({ ...design, rods: [{ id: 'gone', under: 'top', from: 'side-right' }] }, geo.boxes, testCatalog).filter((h) => h.kind === 'closet-rod')).toEqual([])
  })
  it('a lid that lies over its sides has its stays inside them, one by each wall when it takes two', () => {
    const { design } = buildCabinet(
      { kind: 'cabinet', name: 'Baúl', dimensions: { width: 1200, height: 480, depth: 420 }, material: 'T18', base: 'floor', legHeight: 150, wallMounted: false, construction: { ...DEFAULT_CONSTRUCTION, top: 'over' }, columns: [{ width: 1, cells: [{ height: 1, content: 'chest', shelves: 0, doors: null }] }] },
      testCatalog,
    )
    const geo = analyze(design, testCatalog).geo!
    const stays = hardwareParts(design, geo.boxes, testCatalog).flatMap((h) => (h.kind === 'stay' ? [h.x] : []))
    expect(stays).toEqual([geo.boxes.get('side-left')!.x1 + 8, geo.boxes.get('side-right')!.x0 - 8])
  })
  it('puts two hinge cups on the inside of each door of a short cabinet, at the edge with the hinge', () => {
    const { design } = buildCabinet(
      { kind: 'cabinet', name: 'Alacena', dimensions: { width: 760, height: 720, depth: 320 }, material: 'T18', base: 'floor', legHeight: 150, wallMounted: true, construction: DEFAULT_CONSTRUCTION, columns: [{ width: 1, cells: [{ height: 1, content: 'door', shelves: 1, doors: 2 }] }] },
      testCatalog,
    )
    const geo = analyze(design, testCatalog).geo!
    const hinges = hardwareParts(design, geo.boxes, testCatalog).filter((h) => h.kind === 'hinge')
    expect(hinges).toHaveLength(4)
    for (const h of hinges) {
      if (h.kind !== 'hinge') continue
      const door = geo.boxes.get(h.owner)!
      expect(h.center[2]).toBe(door.z0)
      expect(Math.min(h.center[0] - door.x0, door.x1 - h.center[0])).toBeCloseTo(22.5, 5)
    }
  })
  it('puts the plugs of a plugged dowel on the outside face of the piece it goes through, spaced along the joint', () => {
    const { design } = buildCabinet(
      { kind: 'cabinet', name: 'Cajonera', dimensions: { width: 500, height: 900, depth: 450 }, material: 'T18', base: 'floor', legHeight: 150, wallMounted: false, construction: DEFAULT_CONSTRUCTION, columns: [{ width: 1, cells: [{ height: 1, content: 'open', shelves: 1, doors: null }] }] },
      testCatalog,
    )
    const body = design.joints.find((u) => u.type === 'butt-screw' && design.pieces.find((p) => p.id === u.a)?.role === 'side')!
    const plugged = { ...design, joints: design.joints.map((u) => (u.id === body.id ? { ...u, type: 'plugged-dowel' as const } : u)) }
    const geo = analyze(plugged, testCatalog).geo!
    const plugs = hardwareParts(plugged, geo.boxes, testCatalog).filter((h) => h.kind === 'plug')
    expect(plugs.length).toBeGreaterThanOrEqual(2)
    const side = geo.boxes.get(body.a)!
    const other = geo.boxes.get(body.b)!
    const sideIsLeft = (side.x0 + side.x1) / 2 < (other.x0 + other.x1) / 2
    for (const p of plugs) {
      if (p.kind !== 'plug') continue
      expect(p.owner).toBe(body.a)
      expect(p.axis).toBe('x')
      expect(p.outward).toBe(sideIsLeft ? -1 : 1)
      expect(p.center[0]).toBe(sideIsLeft ? side.x0 : side.x1)
      expect(p.center[1]).toBeGreaterThanOrEqual(Math.max(side.y0, other.y0))
      expect(p.center[1]).toBeLessThanOrEqual(Math.min(side.y1, other.y1))
    }
    const along = plugs.map((p) => (p.kind === 'plug' ? p.center[2] : 0))
    expect(new Set(along).size).toBe(plugs.length)
  })

  it('puts no plug where two boards are glued face to face, as the layers of a leg', () => {
    const { design } = buildCabinet(
      { kind: 'cabinet', name: 'Buró', dimensions: { width: 500, height: 600, depth: 350 }, material: 'T18', base: 'legs', legHeight: 150, wallMounted: false, construction: DEFAULT_CONSTRUCTION, columns: [{ width: 1, cells: [{ height: 1, content: 'open', shelves: 1, doors: null }] }] },
      testCatalog,
    )
    const plugged = { ...design, joints: design.joints.map((u) => (u.type === 'butt-screw' || u.type === 'glue-nail' ? { ...u, type: 'plugged-dowel' as const } : u)) }
    const geo = analyze(plugged, testCatalog).geo!
    const owners = new Set(hardwareParts(plugged, geo.boxes, testCatalog).flatMap((h) => (h.kind === 'plug' ? [h.owner] : [])))
    expect([...owners].filter((id) => id.startsWith('leg-'))).toEqual([])
    expect(owners.size).toBeGreaterThan(0)
  })

  it('draws as many screws, dowels and shelf pins as the shopping list counts', () => {
    for (const design of [exampleBookcase, exampleNightstand]) {
      const geo = analyze(design, testCatalog).geo!
      const parts = hardwareParts(design, geo.boxes, testCatalog)
      const bought = (role: string) => estimatePurchase(design, geo, testCatalog).hardware.filter((line) => line.hardware.role === role).reduce((n, line) => n + line.count, 0)
      expect(parts.filter((p) => p.kind === 'screw')).toHaveLength(bought('screw'))
      expect(parts.filter((p) => p.kind === 'dowel')).toHaveLength(bought('dowel'))
      expect(parts.filter((p) => p.kind === 'shelf-pin')).toHaveLength(bought('shelf-pin'))
      // A shelf's spare holes are drilled, not bought.
      expect(parts.filter((p) => p.kind === 'hole' && !p.shows)).toHaveLength(bought('screw') + bought('dowel'))
    }
  })
  it('shows the head of each bolt on the outside of the side it goes through, and its barrel nut under the board it holds', () => {
    const bolted = { ...exampleBookcase, joints: exampleBookcase.joints.map((u) => (u.a.startsWith('side-') && u.type === 'butt-screw' ? { ...u, type: 'connector-bolt' as const, glue: false, hardware: [{ hardwareId: 'connector-bolt-m6', count: null }] } : u)) }
    const geo = analyze(bolted, testCatalog).geo!
    const caps = hardwareParts(bolted, geo.boxes, testCatalog).flatMap((p) => (p.kind === 'cap' ? [p] : []))
    const bolts = estimatePurchase(bolted, geo, testCatalog).hardware.find((line) => line.hardware.role === 'connector-bolt')!.count
    const heads = caps.filter((c) => c.diameter === 14)
    const nuts = caps.filter((c) => c.diameter === 10)
    expect([heads.length, nuts.length]).toEqual([bolts, bolts])
    const left = geo.boxes.get('side-left')!
    for (const h of heads.filter((c) => c.owner === 'side-left')) expect([h.axis, h.outward, h.center[0]]).toEqual(['x', -1, left.x0])
    for (const n of nuts) {
      const board = geo.boxes.get(n.owner)!
      expect([n.axis, n.outward, n.center[1]]).toEqual(['y', -1, board.y0])
      expect(Math.min(n.center[0] - board.x0, board.x1 - n.center[0])).toBeCloseTo(24, 5)
    }
  })
  it('shows the cam of each minifix inside, 34 mm from the edge, and nothing on the outside', () => {
    const cammed = { ...exampleBookcase, joints: exampleBookcase.joints.map((u) => (u.a.startsWith('side-') && u.type === 'butt-screw' ? { ...u, type: 'cam-lock' as const, glue: false, hardware: [{ hardwareId: 'cam-lock-15', count: null }, { hardwareId: 'dowel-8x40', count: 2 }] } : u)) }
    const geo = analyze(cammed, testCatalog).geo!
    const parts = hardwareParts(cammed, geo.boxes, testCatalog)
    const cams = estimatePurchase(cammed, geo, testCatalog).hardware.find((line) => line.hardware.role === 'cam-lock')!.count
    const caps = parts.flatMap((p) => (p.kind === 'cap' ? [p] : []))
    expect(caps).toHaveLength(cams)
    for (const c of caps) {
      const board = geo.boxes.get(c.owner)!
      expect([c.diameter, c.axis, c.outward]).toEqual([15, 'y', -1])
      expect(Math.min(c.center[0] - board.x0, board.x1 - c.center[0])).toBeCloseTo(34, 5)
    }
    expect(caps.some((c) => c.owner.startsWith('side-'))).toBe(false)
    const joints = cammed.joints.filter((u) => u.type === 'cam-lock').length
    expect(parts.filter((p) => p.kind === 'dowel')).toHaveLength(2 * joints)
  })
  it('draws a connector bolt as a 6 mm rod in a 7 mm hole, one for each the shopping list counts', () => {
    const bolted = { ...exampleBookcase, joints: exampleBookcase.joints.map((u) => (u.type === 'butt-screw' ? { ...u, type: 'connector-bolt' as const, glue: false, hardware: [{ hardwareId: 'connector-bolt-m6', count: null }] } : u)) }
    const geo = analyze(bolted, testCatalog).geo!
    const parts = hardwareParts(bolted, geo.boxes, testCatalog)
    const bolts = estimatePurchase(bolted, geo, testCatalog).hardware.find((line) => line.hardware.role === 'connector-bolt')!.count
    expect(bolts).toBeGreaterThan(0)
    expect(parts.filter((p) => p.kind === 'screw' && p.diameter === 6 && p.length === 50)).toHaveLength(bolts)
    expect(parts.filter((p) => p.kind === 'hole' && p.diameter === 7)).toHaveLength(bolts)
  })
  it('runs a screw from the outside face of the piece it goes through into the other, and marks its hole there', () => {
    const geo = analyze(exampleBookcase, testCatalog).geo!
    const u = exampleBookcase.joints.find((j) => j.type === 'butt-screw' && geo.boxes.get(j.a)!.x1 - geo.boxes.get(j.a)!.x0 < 30)!
    const [through, into] = [geo.boxes.get(u.a)!, geo.boxes.get(u.b)!]
    const parts = hardwareParts({ ...exampleBookcase, joints: [u] }, geo.boxes, testCatalog)
    const screws = parts.filter((p) => p.kind === 'screw')
    const length = testCatalog.hardware.find((h) => h.id === u.hardware[0].hardwareId)!.length!
    expect(screws.length).toBeGreaterThanOrEqual(2)
    for (const s of screws) {
      if (s.kind !== 'screw') continue
      expect(s.owner).toBe(u.a)
      expect(s.axis).toBe('x')
      expect(s.length).toBe(length)
      const [head, tip] = [s.center[0] + (s.outward * length) / 2, s.center[0] - (s.outward * length) / 2]
      expect(head).toBeCloseTo(s.outward === 1 ? through.x1 : through.x0, 5)
      expect(tip).toBeGreaterThan(into.x0)
      expect(tip).toBeLessThan(into.x1)
    }
    const holes = parts.filter((p) => p.kind === 'hole')
    expect(holes).toHaveLength(screws.length)
    for (const h of holes) {
      if (h.kind !== 'hole') continue
      expect(h.owner).toBe(u.b)
      expect([into.x0, into.x1]).toContain(h.center[0])
    }
  })
  it('leaves a dowel in the piece that takes it, sticking out no deeper than two thirds of the board it enters', () => {
    const geo = analyze(exampleNightstand, testCatalog).geo!
    const u = exampleNightstand.joints.find((j) => j.id === 'j-shelf-left')!
    const [shelf, side] = [geo.boxes.get(u.a)!, geo.boxes.get(u.b)!]
    const parts = hardwareParts({ ...exampleNightstand, joints: [u] }, geo.boxes, testCatalog)
    const dowels = parts.filter((p) => p.kind === 'dowel')
    expect(dowels).toHaveLength(3)
    for (const d of dowels) {
      if (d.kind !== 'dowel') continue
      expect(d.owner).toBe(u.b)
      const [lo, hi] = [d.center[0] - d.length / 2, d.center[0] + d.length / 2]
      expect(lo).toBeGreaterThanOrEqual(side.x0 + (side.x1 - side.x0) / 3 - 1e-6)
      expect(hi).toBeGreaterThan(shelf.x0)
      expect(d.center[1]).toBeCloseTo((shelf.y0 + shelf.y1) / 2, 5)
      expect(d.center[2]).toBeGreaterThan(shelf.z0)
      expect(d.center[2]).toBeLessThan(shelf.z1)
    }
    expect(parts.filter((p) => p.kind === 'hole' && p.owner === u.a)).toHaveLength(3)
  })
  it('puts the pins of a movable shelf in the side, just under the shelf', () => {
    const geo = analyze(exampleBookcase, testCatalog).geo!
    const u = exampleBookcase.joints.find((j) => j.type === 'shelf-pin')!
    const [shelf, side] = [geo.boxes.get(u.a)!, geo.boxes.get(u.b)!]
    const parts = hardwareParts({ ...exampleBookcase, joints: [u] }, geo.boxes, testCatalog)
    const pins = parts.filter((p) => p.kind === 'shelf-pin')
    expect(pins).toHaveLength(2)
    for (const p of pins) {
      if (p.kind !== 'shelf-pin') throw new Error('not a pin')
      expect(p.owner).toBe(u.b)
      expect(p.center[1] + p.diameter / 2).toBeCloseTo(shelf.y0, 5)
      const [lo, hi] = [p.center[0] - p.length / 2, p.center[0] + p.length / 2]
      expect(lo < side.x1 && hi > side.x0).toBe(true)
      expect(lo < shelf.x1 && hi > shelf.x0).toBe(true)
    }
  })
  it('drills the side above and below each pin every 32 mm, on the face toward the shelf, within the side', () => {
    const geo = analyze(exampleBookcase, testCatalog).geo!
    const u = exampleBookcase.joints.find((j) => j.type === 'shelf-pin')!
    const side = geo.boxes.get(u.b)!
    const parts = hardwareParts({ ...exampleBookcase, joints: [u] }, geo.boxes, testCatalog)
    const pin = parts.find((p) => p.kind === 'shelf-pin')
    if (pin?.kind !== 'shelf-pin') throw new Error('no pin')
    const row = parts.filter((p) => p.kind === 'hole' && p.center[2] === pin.center[2])
    expect(row.length).toBeGreaterThan(0)
    for (const h of row) {
      if (h.kind !== 'hole') throw new Error('not a hole')
      expect(h).toMatchObject({ owner: u.b, axis: 'x', diameter: 5, shows: true })
      expect([side.x0, side.x1]).toContain(h.center[0])
      expect(Math.abs(h.center[1] - pin.center[1]) % 32).toBeCloseTo(0, 5)
      expect(h.center[1]).toBeGreaterThan(side.y0)
      expect(h.center[1]).toBeLessThan(side.y1)
    }
  })
})
