import { endAt, makePiece, ref, startAt } from '../../design/builders'
import { resolveGeometry, roundTo } from '../../design/resolve'
import { AXES, overallSize, type Axis, type Design, type Dimensions, type Extent, type Piece } from '../../design/schema'
import { materialById, type Catalog } from '../../materials/catalog'
import { applyOperations } from '../../editing/operations/apply'
import type { Operation } from '../../editing/operations/schema'
import { cite, noReference, STRUCTURE, VALUES, type Source } from '../../sources'
import type { PlanRule } from './module'

// What every module builds the same way: panels, drawers that may not fit, supports every so often and the numbers they share.

/** The board a module takes when its material is not in the catalog. */
export const DEFAULT_THICKNESS = 18

/** Where the chat sends the person to change a plan: the Studio's button reads «Exterior», and on a phone it is only its pencil. */
export const WHERE_TO_EDIT = 'con el lápiz «Exterior», arriba del mueble'

export const thicknessOf = (catalog: Catalog, material: string) => materialById(catalog, material)?.thickness ?? DEFAULT_THICKNESS

/**
 * The longest a bed platform or a table top goes unsupported: the bottom of the reference's 600–700 for a continuous 18 mm platform.
 * The bed check (BED_SPAN) is critical past the top, 700; a cabinet floor on legs is another case, reviewed past 800 (ASSUMPTIONS.floorSpan).
 */
export const MAX_SPAN = 600

/** Where the anchor to the wall goes, for one that stands and for one that hangs (estructura.md §6.3). */
export const HOW_TO_ANCHOR = 'Se fija por la cubierta o por un travesaño de arriba, nunca por la trasera, con al menos dos anclajes a un poste o a muro sólido.'

/** The least and the most a measure of a plan takes, in mm: under it nothing is a piece of furniture, and past it no board of a sheet reaches. */
export const PLAN_MEASURE = { min: 100, max: 2400 } as const

/** A rule per measure that keeps it inside PLAN_MEASURE and says so by the name the form gives it ("El largo"). */
export const measureRules = <P>(measures: { path: string[]; noun: string; get: (plan: P) => number }[]): PlanRule<P>[] =>
  measures.map(({ path, noun, get }) => ({ holds: (plan) => get(plan) >= PLAN_MEASURE.min && get(plan) <= PLAN_MEASURE.max, message: `${noun} va de ${PLAN_MEASURE.min} a ${PLAN_MEASURE.max} mm.`, path }))

/** The three outside measures of a plan that has them; `width` is what the form calls it. */
export const outsideRules = <P extends { dimensions: Dimensions }>(width = 'El ancho'): PlanRule<P>[] =>
  measureRules<P>([
    { path: ['dimensions', 'height'], noun: 'El alto', get: (p) => p.dimensions.height },
    { path: ['dimensions', 'width'], noun: width, get: (p) => p.dimensions.width },
    { path: ['dimensions', 'depth'], noun: 'El fondo', get: (p) => p.dimensions.depth },
  ])

/** Kick plate heights: bedroom and living-room furniture stands on 50–70, and so does a bed's row of drawers (kitchens take 80–100: KITCHEN_KICK). */
export const KICK_HEIGHT = { cabinet: 70, pedestal: 70, bed: 70 } as const
export const KICK_SETBACK = 30
/** A kitchen kick: taller and further back, so feet fit under the counter. */
export const KITCHEN_KICK = { height: 100, setback: 50 } as const
/** On legs: from the floor to the underside of the box, the height of the frame under it, the depth of a leg of two glued layers, and how far legs and frame sit back from the edges. */
export const LEG_HEIGHT = 150
/** What a person may choose for the legs' height, and the least that must stay for the box above them (the total height includes the legs). */
export const LEG_HEIGHT_RANGE = { min: 100, max: 300 } as const
export const MIN_CARCASS_HEIGHT = 200
/** The least a column leaves clear between its two boards. */
export const MIN_COLUMN_CLEAR = 100
export const LEG_APRON = 80
export const LEG_WIDTH = 72
/** A tapered leg's depth at the floor. */
export const LEG_FOOT = 36
export const LEG_INSET = 30
/** The hole a cable pass is: its diameter, and how far its center is above the floor of its cell, or in front of a desk's back apron. */
export const CABLE_HOLE = 60
export const CABLE_RISE = 60
/** How far the foot of a splayed leg stands out from where a straight one would. */
export const LEG_LEAN = 20
/** A bed's trim: how far the lip that keeps the mattress in rises over the platform, and how far the cap over a headboard reaches toward the mattress. */
export const MATTRESS_LIP = 40
export const CAP_OVERHANG = 20
/** How thick a mattress is taken to be, and how far over it a daybed's backrest has to rise to lean on. */
export const MATTRESS_THICKNESS = 260
export const BACKREST_RISE = 300
/** The tallest base the reference finds comfortable to sit on and get up from. */
export const TALLEST_BASE = 450
/** From this height a hinged door may bow if one face takes more moisture than the other. */
export const TALL_DOOR = 1800
/** A bed's slats: how wide each one is and the widest gap between two. */
export const SLAT = { width: 100, gap: 75 } as const
/** The longest a slat runs between two supports. */
export const SLAT_SPAN = 700
/** How tall the rail is that carries the slats where no side board does: over a drawer, and halfway across a wide bed. */
export const SLAT_RAIL = 80
/** How far under the top edge of the sides the slats rest, and how much shorter than the room between the sides each one is, at each end. */
export const SLAT_RECESS = 20
export const SLAT_PLAY = 2
/** The ledger the ends of the slats rest on, glued and screwed to the inside of each side: how tall, and how many boards face to face. */
export const LEDGER = { height: 40, layers: 2 } as const
/** The corner sawn off the front of a daybed's arm: how far it runs along the top and how far it comes down the front. */
export const ARM_SLOPE = { run: 240, drop: 120 } as const
/** What stays of the front of the arm over the mattress lip, so the cut never reaches where the lip is screwed. */
export const ARM_FRONT = 60
export const MODULE_SOURCES: Record<string, Source> = {
  DEFAULT_THICKNESS: cite(VALUES, '3-espesores-por-pieza', 'Laterales, piso, techo'),
  MAX_SPAN: cite(STRUCTURE, '73-camas', 'también necesita apoyos a cada ≈ 600–700 mm'),
  KICK_HEIGHT: cite(VALUES, '10-medidas-de-muebles-y-ergonomía', '**50–70** alto en recámara'),
  KITCHEN_KICK: cite(VALUES, '10-medidas-de-muebles-y-ergonomía', '**80–100** alto × **50** remetido en cocina'),
  KICK_SETBACK: noReference('the reference sets a kick back 50 mm only in kitchens; 30 is Knotty’s for bedroom and living-room furniture'),
  LEG_HEIGHT: noReference('the reference gives no height for legs under a box; about 150 is what the reference sideboard KC-APA-01 (940 × 1600 × 400 on four splayed legs) shows'),
  PLAN_MEASURE: noReference('the reference gives typical measures, not hard limits: 100 is the least the chat already reads as a measure and the least height Capture takes, and 2400 is the most Capture takes, just under the usable sheet'),
  LEG_HEIGHT_RANGE: noReference('the reference gives no range for legs: under 100 the 80 mm apron nearly touches the floor, over 300 they need a thicker section and bracing'),
  MIN_COLUMN_CLEAR: noReference('the reference gives no least width for an opening; under 100 mm clear a hand does not go in, and it is the least the plan takes as a measure. The narrowest column of a ficha is 131'),
  MIN_CARCASS_HEIGHT: noReference('the reference gives no least box height; under 200 a bottom, a top and a drawer or a shelf no longer fit between them'),
  LEG_APRON: cite(STRUCTURE, '21-mesas-y-escritorios-patas-faldón-y-bamboleo', 'de 80–120 mm de alto'),
  LEG_WIDTH: cite(STRUCTURE, '21-mesas-y-escritorios-patas-faldón-y-bamboleo', '2 × 18 = 36 × 72 mm'),
  LEG_FOOT: noReference('the reference gives no taper for a leg; 36 leaves the foot square with the two glued layers, half the 72 under the apron'),
  CABLE_HOLE: noReference('the reference names the cable pass of a TV unit and gives no size; 60 is a size hole saws and plastic grommets are sold in, and a plug goes through it'),
  CABLE_RISE: noReference('the reference gives no place for it; a diameter above the floor of the cell keeps the hole whole in the back and behind what stands there, and a diameter in front of a desk’s back apron keeps it clear of the apron'),
  LEG_LEAN: noReference('the reference gives no splay for a leg; 20 of the 30 the legs are set back, so the foot stays under the furniture and clear of what is nailed to its edge'),
  LEG_INSET: noReference('the same setback as a kick, KICK_SETBACK: the legs stay out of the way of feet and still stand close to the edges'),
  MATTRESS_LIP: noReference('the reference gives no height for a mattress lip; 40 is under a sixth of the 260 mm mattress, enough to stop it sliding and low enough to sit on'),
  SLAT: cite(VALUES, '11-colchones-de-méxico-y-bases-de-cama', 'Separación entre tablillas'),
  SLAT_SPAN: cite(VALUES, '11-colchones-de-méxico-y-bases-de-cama', 'Claro de tablilla de 18 × 100'),
  SLAT_RECESS: noReference('an 18 mm slat and 2 mm over it, so the mattress rests on the edges of the sides and the slats do not rub them; the reference gives no recess'),
  SLAT_PLAY: noReference('the same 2 mm as between two fronts, so a slat cut a hair long still drops in; the reference gives none'),
  LEDGER: noReference('two boards face to face seat a slat on about 34 mm, where one would leave 16; the reference gives no section for a ledger, nor how it is fastened'),
  SLAT_RAIL: noReference('the same 80 mm as the apron under a table, which carries more; the reference gives no section for the rail under a bed\'s slats'),
  ARM_SLOPE: noReference('chosen, not sourced: a cut twice as long as it is deep reads as a slope, and 120 leaves most of the arm to lean on'),
  ARM_FRONT: noReference('Knotty’s margin over the lip for the screws that hold it to the arm'),
  MATTRESS_THICKNESS: cite(VALUES, '11-colchones-de-méxico-y-bases-de-cama', 'Grosor de colchón'),
  BACKREST_RISE: noReference('the reference gives no height for a backrest over a seat; 300 is workshop judgment for where a back starts to hold someone leaning, to be replaced by a sourced row'),
  TALLEST_BASE: cite('muebles-y-medidas.md', '27-burós-y-camas', 'Así que la base (del piso a donde apoya el colchón)'),
  TALL_DOOR: cite(STRUCTURE, '5-puertas', 'una puerta de más de ≈ 1 800 mm puede arquearse'),
  CAP_OVERHANG: noReference('the reference describes a cap (copete) in plywood as a straight strip and gives no overhang; 20 shows its edge as a shadow line without a ledge to catch on'),
}

type PanelSpec = Omit<Parameters<typeof makePiece>[0], 'material'>

/** A panel of the plan's plywood, banded on its front edge unless told otherwise. */
export const panelOf =
  (material: string) =>
  (p: PanelSpec): Piece =>
    makePiece({ material, edges: ['front'], ...p })

/** A leg of two layers of the board glued face to face: the first where it is placed, the second on the side the leg grows towards. */
export const legLayers = (material: string, id: string, name: string, first: Extent, towards: 'right' | 'left', y: Extent, z: Extent): Piece[] =>
  [1, 2].map((layer) =>
    makePiece({ material, id: `${id}-${layer}`, name: `${name} (capa ${layer})`, role: 'divider', normal: 'x', x: layer === 1 ? first : towards === 'right' ? startAt(ref(`${id}-1.x1`)) : endAt(ref(`${id}-1.x0`)), y, z }),
  )

/** How many supports split a length so no stretch between them is longer than `span`, each support `t` thick. */
export const supportsAcross = (length: number, t: number, span = MAX_SPAN) => Math.ceil(length / (span + t)) - 1

export type AddDrawer = Extract<Operation, { op: 'addDrawer' }>

/** The operation notches the front it adds; a module decides how its fronts open once they are all in place, so it takes the front bare. */
function unpulled(design: Design, front: string): Design {
  const { pullsOf: { [front]: _, ...others } = {}, ...rest } = design
  const bare = ({ cuts: _cuts, ...piece }: Piece): Piece => piece
  return { ...rest, ...(Object.keys(others).length ? { pullsOf: others } : {}), pieces: design.pieces.map((p) => (p.id === front ? bare(p) : p)) }
}

const LEFT_OPEN = ' Lo dejé como hueco abierto.'

/** Which drawers `addDrawers` left out and why the first one did, from its notes: what a refusal says besides the count. */
export function drawersLeftOut(notes: string[]): string | null {
  const left = notes.filter((n) => n.endsWith(LEFT_OPEN)).map((n) => n.slice(0, -LEFT_OPEN.length))
  if (!left.length) return null
  const names = left.map((n) => n.slice(0, n.indexOf(': ')))
  return `No ${names.length === 1 ? 'cupo' : 'cupieron'}: ${names.join(', ')}. ${left[0].slice(left[0].indexOf(': ') + 2)}`
}

/** Drawers go one by one: one that does not fit is left out and said instead of failing the whole piece. `placed` finishes one that went in. */
export function addDrawers(design: Design, drawers: AddDrawer[], catalog: Catalog, placed: (design: Design, drawer: AddDrawer) => Design = (d) => d): { design: Design; notes: string[] } {
  const notes: string[] = []
  for (const drawer of drawers) {
    const result = applyOperations(design, [drawer], catalog)
    if (!result.ok) {
      notes.push(`${drawer.name}: ${result.errors[0]?.message ?? 'no cupo'}${LEFT_OPEN}`)
      continue
    }
    design = placed(unpulled(result.value.design, `${drawer.group}-front`), drawer)
  }
  return { design, notes }
}

/** The drawers the plan asks for against the ones `addDrawers` placed; `where` is what they did not fit in: "en esos huecos". */
export function drawersShort(design: Design, asked: number, where: string): string | null {
  const built = design.pieces.filter((p) => p.role === 'drawer-front').length
  return built === asked ? null : `Solo caben ${built} de ${asked} cajones ${where}.`
}

export const cm = (mm: number) => `${(mm / 10).toLocaleString('es-MX', { maximumFractionDigits: 1 })} cm`

/** The header line of a piece of furniture known by its outside measures. */
export const measuresSummary = (dimensions: Dimensions) => `${overallSize(dimensions)} · ${cm(dimensions.width)} de ancho`

/** A label as it reads inside a sentence: "Frentes de cajón" → "frentes de cajón". */
export const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

/** The whole millimetre nearest a place along an axis; a half goes toward where the axis starts, whatever the order it was added up in. */
export const wholeNear = (mm: number) => Math.ceil(roundTo(mm, 3) - 0.5)

const samePlace = (a: number, b: number) => Math.abs(a - b) < 1e-9

/** Every place a module gave as a share, moved to a whole millimetre once the faces around it resolve: a module knows an opening only by them. A board that stands at a share forms openings and goes to the nearest (`wholeNear`), so the odd millimetre lands in the last one; a board that ends at a share goes into an opening and only gets shorter, so no fit comes out tighter than designed. */
export function wholeMillimetres(design: Design, catalog: Catalog): Design {
  let placed = design
  // A share inside a share settles after the one around it: one pass per level.
  for (let level = 0; level < design.pieces.length; level++) {
    const geometry = resolveGeometry(placed, catalog)
    if (!geometry.ok) return design
    let moved = false
    const whole = (asked: Piece, now: Piece, axis: Axis, end: 'from' | 'to') => {
      const [share, last] = [asked[axis][end], now[axis][end]]
      if (share?.type !== 'between' || last?.type !== 'between') return last
      const exact = geometry.value.measure(share, axis)
      const to = axis === asked.normal ? wholeNear(exact) : end === 'from' ? Math.ceil(roundTo(exact, 3)) : Math.floor(roundTo(exact, 3))
      const offset = samePlace(to, exact) ? share.offset : share.offset + to - exact
      moved ||= !samePlace(offset, last.offset)
      return { ...share, offset }
    }
    const pieces = design.pieces.map((asked, i) => {
      const now = placed.pieces[i]
      const [x, y, z] = AXES.map((axis) => ({ ...asked[axis], from: whole(asked, now, axis, 'from'), to: whole(asked, now, axis, 'to') }))
      return { ...asked, x, y, z }
    })
    if (!moved) return placed
    placed = { ...design, pieces }
  }
  return placed
}
