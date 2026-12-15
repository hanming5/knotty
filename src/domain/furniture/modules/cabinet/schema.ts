import { z } from 'zod'
import { Pulls } from '../../../design/schema'
import { pullFor, type FrontMount } from '../fronts'
import { Cell, Column } from '../../reading/reading'
import { LEANING_LEG_STYLE, LeaningLegStyle } from '../legs'
import { Assembly } from '../assembly'
import { EDGE_BANDING, EdgeBanding } from '../edgeBanding'
import { KICK_HEIGHT, KICK_SETBACK, KITCHEN_KICK, LEG_HEIGHT, LEG_HEIGHT_RANGE, MIN_CARCASS_HEIGHT } from '../common'
import { DEFAULT_FINGERS, FINGERS_RANGE } from '../fingerJoints'
import type { Labels } from '../module'

// A cabinet from a plan: measures, how it is built, and a grid of columns and cells. Knotty builds every piece, so pieces cannot overlap by construction.

const FrontStyle = z.enum(['flat', 'grooved'])
const HingeSide = z.enum(['left', 'right'])

/** How a carpenter would build it: each option is a different way of joining the same box. */
export const CabinetConstruction = z.object({
  doors: z.enum(['overlay', 'inset', 'sliding']).describe('overlay: the door covers the front of the furniture; inset: the door sits inside the opening; sliding: the leaves slide in grooves inside the opening, with no hinges'),
  drawerFronts: z.enum(['inset', 'overlay']).describe('inset: the drawer front sits inside the opening; overlay: the front covers the front of the furniture'),
  top: z.enum(['between', 'over', 'fingers']).describe('between: the top goes between the sides; over: the top sits on the sides; fingers: the top goes over the sides and the corners are cut as interlocking fingers'),
  back: z.enum(['nailed', 'none']).describe('nailed: 6 mm back nailed on; none: no back'),
  shelves: z.enum(['movable', 'fixed']).describe('movable: shelves on pins; fixed: screwed'),
  fronts: FrontStyle.default('flat').describe('flat: smooth doors and drawer fronts; grooved: ribbed with vertical router grooves'),
  hinges: z.enum(['outside', 'inside', ...HingeSide.options]).default('outside').describe('One-leaf doors: outside hang on the edge nearest a side, inside toward the middle; left or right, all on that side'),
  pulls: Pulls.optional().describe('Absent: a notch on each inset front, none on the rest. none: no pull; notch: routed in each front; handle: one per door leaf and drawer front'),
  drawerCorners: z.enum(['screwed', 'fingers']).default('screwed').describe('screwed, or fingers: the four corners of each drawer box cut as interlocking fingers'),
})
export type CabinetConstruction = z.infer<typeof CabinetConstruction>

/** The choices of the construction a cell can make on its own; one more is one more key here, and the build and the cell sheet read them all alike. */
export const CellChoices = z
  .object({
    pulls: Pulls.optional().describe('How the fronts of this opening are opened'),
    fronts: FrontStyle.optional().describe('The style of the fronts of this opening'),
    hinges: HingeSide.optional().describe('The side the one-leaf door of this opening hangs on'),
    doors: z.enum(['inset', 'sliding']).optional().describe("The doors of this opening against the furniture's: sliding where the furniture's swing, inset where the furniture's slide"),
  } satisfies { [K in keyof CabinetConstruction]?: z.ZodOptional<z.ZodType<CabinetConstruction[K]>> })
  .describe("What this opening chooses against construction; a choice absent is the furniture's")
export type CellChoice = keyof z.infer<typeof CellChoices>
export type CellChoices = Partial<Pick<CabinetConstruction, CellChoice>>
export const CELL_CHOICES = Object.keys(CellChoices.shape) as CellChoice[]

/** How the doors of a cell close: as the cell says, or else as the furniture's do. */
export const doorsIn = (construction: CabinetConstruction, cell: PlanCell) => choiceIn(construction, cell.own, 'doors')

/** The choices a cell can make on its own: those of its fronts, so only a cell with doors or a drawer; how they close only for doors, and the hinge side only where one leaf swings. */
export const choicesFor = (cell: PlanCell, construction: CabinetConstruction): CellChoice[] => {
  if (cell.content !== 'door' && cell.content !== 'drawer') return []
  const swingsAlone = cell.content === 'door' && (cell.doors ?? 1) < 2 && doorsIn(construction, cell) !== 'sliding'
  return CELL_CHOICES.filter((key) => (key === 'hinges' ? swingsAlone : key !== 'doors' || cell.content === 'door'))
}

/** The values a cell may choose for a key: a cell says a side for its hinges, since nearest a side or toward the middle only reads across the whole furniture. */
export const cellOptions = (key: CellChoice, construction: CabinetConstruction): readonly string[] => (key === 'doors' ? [mixesWith(construction)] : CellChoices.shape[key].unwrap().options)

/** What `shelves` says once a cell holds something else: the shelves it had behind a door or in the open, a chest's floor raised to mid-height, nothing otherwise. */
export const shelvesFor = (cell: PlanCell, content: PlanCell['content']): PlanCell['shelves'] => (content === 'open' || content === 'door' ? (cell.content === 'chest' ? 0 : (cell.shelves ?? 0)) : content === 'chest' ? 1 : null)

/** A cell with another content: it keeps only what the new content can have, so a drawer is not left with the rod of the open cell it was. */
export function withContent(cell: PlanCell, content: PlanCell['content']): PlanCell {
  const { back, rod, cable, ...rest } = cell
  return {
    ...rest,
    ...(content === 'void' || back === undefined ? {} : { back }),
    ...(content === 'open' || content === 'door' ? { ...(rod === undefined ? {} : { rod }), ...(cable === undefined ? {} : { cable }) } : {}),
    content,
    shelves: shelvesFor(cell, content),
    doors: content === 'door' ? (cell.doors ?? 1) : null,
  }
}

/** The one other way a cell's doors may close: a carcass is cut for overlay fronts or for inset ones, so a cell only trades swinging for sliding. Sliding leaves run inside the opening, as inset ones sit. */
export const mixesWith = (construction: CabinetConstruction) => (construction.doors === 'sliding' ? 'inset' : 'sliding')

/** How the fronts of a cell sit: a drawer's as the furniture's drawer fronts, a door's as the cell or the furniture says; a chest opens by its lid. */
const mountIn = (construction: CabinetConstruction, cell: PlanCell): FrontMount => (cell.content === 'drawer' ? construction.drawerFronts : cell.content === 'chest' ? 'lid' : doorsIn(construction, cell))

/** How the fronts of a cell open when the cell does not choose: as the furniture says, or else by how they sit. */
export const pullsIn = (construction: CabinetConstruction, cell: PlanCell): Pulls => pullFor(construction.pulls, mountIn(construction, cell))

/** Two levels: what the cell chose, or else the furniture's. */
export const choiceIn = <K extends CellChoice>(construction: CabinetConstruction, own: CellChoices | undefined, key: K): CabinetConstruction[K] => own?.[key] ?? construction[key]

export const DEFAULT_CONSTRUCTION: CabinetConstruction = { doors: 'overlay', drawerFronts: 'inset', top: 'between', back: 'nailed', shelves: 'movable', fronts: 'flat', hinges: 'outside', drawerCorners: 'screwed' }

/**
 * A cell of a plan: what the expert can say, plus what only a ficha or the editor writes: `void`, a stretch of a column where nothing is built,
 * `chest`, a covered cell opened from above by a lid that lifts into the open cell over it, `columns`, a cell split into columns of its own, each with its cells, as deep as it takes, `back`, a cell that has a back or not against the furniture's choice, `rod`, a closet rod to hang clothes from, and `own`, the rest of what it chooses on its own.
 */
export const PlanCell = Cell.extend({
  content: z
    .enum([...Cell.shape.content.options, 'chest', 'void'])
    .describe('open: open; drawer: drawer; door: door; closed: covered, not opening; chest: covered at the front and opened from above, its lid is the floor of the open cell over it, and with shelves 1 its own floor is raised to mid-height; void: nothing is built there'),
  get columns() {
    return z.array(PlanColumn).optional().describe('The cell split into columns, left to right; its own content is not built')
  },
  back: z.boolean().optional().describe('Whether this opening has a back; absent, as construction.back says'),
  rod: z.boolean().optional().describe('A closet rod under the top of this opening, from wall to wall, in an open opening or behind doors; it takes the place of the shelves'),
  cable: z.boolean().optional().describe('A hole in the back behind this opening for cables, in an open opening or behind doors'),
  own: CellChoices.optional(),
})
export type PlanCell = z.infer<typeof PlanCell>
export const PlanColumn = Column.extend({ cells: z.array(PlanCell).describe('Openings from bottom to top') })
export type PlanColumn = z.infer<typeof PlanColumn>

/** Every cell that holds something, those inside a split cell included, left to right and bottom to top. */
export const leafCells = (columns: PlanColumn[]): PlanCell[] => columns.flatMap((c) => c.cells.flatMap((cell) => (cell.columns ? leafCells(cell.columns) : [cell])))

const COLUMNS = 'Left to right; each one with its openings from bottom to top'
/** The columns as the expert says them, without `void`: what it sees stays as it was. */
export const ExpertColumns = z.array(Column).min(1).describe(COLUMNS)

const LEG_HEIGHT_MESSAGE = `Las patas miden entre ${LEG_HEIGHT_RANGE.min} y ${LEG_HEIGHT_RANGE.max} mm.`

export const CabinetPlan = z.object({
  kind: z.literal('cabinet'),
  name: z.string().describe('Name of the furniture for the person, in Spanish: "Librero", "Buró con cajón"'),
  dimensions: z.object({ width: z.number().positive(), height: z.number().positive(), depth: z.number().positive() }).describe('Outside measures in mm'),
  material: z.string().describe('Plywood id for the carcass, usually "T18"'),
  base: z
    .enum(['kick', 'floor', 'legs'])
    .describe('kick: kick plate at the front; floor: the bottom of the furniture sits directly on the floor; legs: the box stands on legs under a frame screwed to its bottom, as sideboards and credenzas do'),
  legHeight: z
    .number()
    .min(LEG_HEIGHT_RANGE.min, LEG_HEIGHT_MESSAGE)
    .max(LEG_HEIGHT_RANGE.max, LEG_HEIGHT_MESSAGE)
    .default(LEG_HEIGHT)
    .describe(`Leg height in mm with base legs, ${LEG_HEIGHT_RANGE.min}–${LEG_HEIGHT_RANGE.max}; inside the total height, the box keeps ${MIN_CARCASS_HEIGHT}+`),
  legStyle: LeaningLegStyle.optional().describe(LEANING_LEG_STYLE),
  kick: z.enum(['low', 'kitchen']).optional().describe('With base kick: low (default), or kitchen: taller and set back further, for a base cabinet someone stands at'),
  wallMounted: z.boolean().describe('Whether it is anchored to or hung from the wall'),
  construction: CabinetConstruction,
  drawerFingers: z.number().int().min(FINGERS_RANGE.min).max(FINGERS_RANGE.max).optional().describe(`Fingers per corner with drawerCorners fingers; absent is ${DEFAULT_FINGERS}`),
  columns: z.array(PlanColumn).min(1).describe(COLUMNS),
  assembly: Assembly.optional().describe('glued (default); bolts or cams: no glue, comes apart to move'),
  edges: EdgeBanding.optional().describe(EDGE_BANDING),
})
export type CabinetPlan = z.infer<typeof CabinetPlan>

/** The expert names the kind by the field it fills, so its cabinet has no `kind` and uses `ExpertColumns` (without `void`, `chest`, split cells or per-cell overrides). */
export const ExpertCabinetPlan = CabinetPlan.omit({ kind: true }).extend({ columns: ExpertColumns })
export type ExpertCabinetPlan = z.infer<typeof ExpertCabinetPlan>

/** How high the kick stands and how far back from the front it sits. */
export const kickOf = (plan: Pick<CabinetPlan, 'kick'>) => (plan.kick === 'kitchen' ? KITCHEN_KICK : { height: KICK_HEIGHT.cabinet, setback: KICK_SETBACK })

/** A rod hangs where clothes can be reached and have room under them: an open cell or one behind doors, not split. */
export const hangs = (cell: PlanCell) => !!cell.rod && !cell.columns && (cell.content === 'open' || cell.content === 'door')

/** Cables come out of a cell things stand in: an open one or one behind doors, not split. */
export const passesCables = (cell: PlanCell) => !!cell.cable && !cell.columns && (cell.content === 'open' || cell.content === 'door')

/** What sliding doors ask of whoever builds them, said wherever they are chosen. */
export const SLIDING_HINT = 'Sin bisagras: corren en ranuras del tablero de abajo y del de arriba. Las ranuras se fresan con router y guía, que es herramienta de taller; sin él, pídelas en la maderería.'

/** The words for each choice of a cabinet's plan, capitalized as on the form; inside a sentence they go in lowercase. */
export const CABINET_LABELS = {
  base: {
    kick: { option: 'Con zoclo', phrase: 'con zoclo', hint: 'El zoclo es la tira de abajo al frente, remetida: levanta el mueble del piso y lo cuida de golpes y humedad.' },
    floor: { option: 'Directa', phrase: 'sin zoclo', hint: 'Sin zoclo ni patas: el mueble se apoya en el piso, o va colgado del muro.' },
    legs: { option: 'Con patas', phrase: 'con patas', hint: 'Sobre patas de triplay, de dos capas pegadas: deja libre el piso para limpiar por debajo.' },
  } satisfies Labels<CabinetPlan['base']>,
  kick: {
    low: { option: 'Bajo', phrase: 'zoclo bajo', hint: `De ${KICK_HEIGHT.cabinet} mm de alto y ${KICK_SETBACK} remetido: el de un mueble de recámara o de sala.` },
    kitchen: { option: 'De cocina', phrase: 'zoclo de cocina', hint: `De ${KITCHEN_KICK.height} mm de alto y ${KITCHEN_KICK.setback} remetido: deja lugar a los pies de quien trabaja de pie frente al mueble.` },
  } satisfies Labels<NonNullable<CabinetPlan['kick']>>,
  cell: { open: 'Abierto', drawer: 'Cajón', door: 'Puerta', closed: 'Tapado', chest: 'Baúl', void: 'Vacío' } satisfies Record<PlanCell['content'], string>,
  construction: {
    doors: {
      label: 'Puertas',
      options: { overlay: 'Sobrepuestas', inset: 'Embutidas', sliding: 'Corredizas' },
      hints: {
        overlay: 'Cubren el frente del mueble y giran en bisagras de cazoleta.',
        inset: 'Quedan dentro del hueco, al ras del frente, y dejan ver los cantos del mueble.',
        sliding: SLIDING_HINT,
      },
    },
    drawerFronts: { label: 'Frentes de cajón', options: { inset: 'Embutidos', overlay: 'Sobrepuestos' } },
    top: { label: 'Techo', options: { between: 'Entre laterales', over: 'Cubierta encima', fingers: 'Cubierta con dedos' } },
    back: { label: 'Trasera', options: { nailed: 'Clavada', none: 'Sin trasera' } },
    shelves: {
      label: 'Tipo de repisa',
      options: { movable: 'Móviles', fixed: 'Fijas' },
      // The chat still reads «repisas fijas», which the label no longer spells.
      phrases: { movable: 'repisas móviles', fixed: 'repisas fijas' },
      hints: { movable: 'Descansan sobre soportes, unos pernitos metidos en agujeros de 5 mm de los laterales: se quitan y se ponen.', fixed: 'Van unidas a los laterales y ya no se mueven: le dan firmeza al mueble.' },
    },
    fronts: { label: 'Frentes', options: { flat: 'Lisos', grooved: 'Ranurados' } },
    hinges: { label: 'Bisagras', options: { outside: 'Afuera', inside: 'Adentro', left: 'Izquierda', right: 'Derecha' } },
    pulls: { label: 'Jaladeras', options: { none: 'Ninguna', notch: 'Muesca', handle: 'Jaladera' } },
    drawerCorners: { label: 'Esquinas del cajón', options: { screwed: 'Atornilladas', fingers: 'De dedos' } },
  } satisfies { [K in keyof CabinetConstruction]-?: { label: string; options: Record<NonNullable<CabinetConstruction[K]>, string>; hints?: Record<NonNullable<CabinetConstruction[K]>, string>; phrases?: Record<NonNullable<CabinetConstruction[K]>, string> } },
}

/** Fractions as given may not add up to 1; they are scaled so they do. */
export const shares = (values: number[]) => {
  const total = values.reduce((s, v) => s + v, 0) || 1
  let sum = 0
  return values.map((v) => (sum += v / total))
}

/** Overlay fronts sit in front of the carcass, which stops one thickness short of the front to make room for them. */
export const hasOverlays = (plan: CabinetPlan) =>
  leafCells(plan.columns).some((c) => ((c.content === 'door' || c.content === 'closed' || c.content === 'chest') && doorsIn(plan.construction, c) === 'overlay') || (c.content === 'drawer' && plan.construction.drawerFronts === 'overlay'))

/** The cells of a column that are built: from the first to the last that is not void. */
export const builtRange = (column: PlanColumn) => {
  const built = column.cells.flatMap((c, j) => (c.content === 'void' ? [] : [j]))
  return { lo: built[0] ?? 0, hi: built[built.length - 1] ?? -1, count: built.length, last: column.cells.length - 1 }
}

/** Sliding doors can run in front of a cell split into columns: a `door` cell with columns, all of them open behind the leaves. */
export const slidBehind = (l: { build: CabinetConstruction }, cell: PlanCell) => doorsIn(l.build, cell) === 'sliding' && cell.content === 'door' && !!cell.columns && leafCells(cell.columns).every((c) => c.content === 'open')

/** With a chest at the top of every column the top of the furniture is their one lid; fingers at its corners would hold it shut. */
export const toppedByLid = (plan: CabinetPlan) => plan.construction.top !== 'fingers' && plan.columns.every((c) => c.cells.at(-1)?.content === 'chest' && !c.cells.at(-1)!.columns)

/** Every cell with something to count or to choose for: the leaves, and a split cell whose sliding doors run in front of its columns. */
export const frontedCells = (plan: CabinetPlan): PlanCell[] => {
  const walk = (columns: PlanColumn[]): PlanCell[] => columns.flatMap((c) => c.cells.flatMap((cell) => (cell.columns ? [...(slidBehind({ build: plan.construction }, cell) ? [cell] : []), ...walk(cell.columns)] : [cell])))
  return walk(plan.columns)
}

export const hasCell = (p: CabinetPlan, test: (cell: PlanCell) => boolean) => frontedCells(p).some(test)

/** What the fronts take when the plan does not say their pulls: a notch as soon as one of them is inset, since each is resolved by how it sits. */
export const pullsShown = (p: CabinetPlan): Pulls => p.construction.pulls ?? (hasCell(p, (x) => (x.content === 'door' || x.content === 'drawer') && pullsIn(p.construction, x) === 'notch') ? 'notch' : 'none')

/** A way of building as the form shows it and the changes name it: what the plan says, and for the pulls what gets built when it says nothing. */
export const shown = <K extends keyof CabinetConstruction>(p: CabinetPlan, key: K): NonNullable<CabinetConstruction[K]> => (key === 'pulls' ? pullsShown(p) : p.construction[key]) as NonNullable<CabinetConstruction[K]>
