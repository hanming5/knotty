import { assemblyPart } from '../assembly'
import { lower } from '../common'
import { LEANING_LEG_STYLE_LABELS } from '../legs'
import { counted, sizePart, woodPart, type Parts } from '../parts'
import { CABINET_LABELS, choicesFor, frontedCells, leafCells, type CabinetPlan, type PlanCell } from './schema'
import { doorLeavesAsked } from './describe'

/** How many cells of one content choose something of their own, said after the part's summary. */
function ownWay(plan: CabinetPlan, content: PlanCell['content']): string {
  const n = leafCells(plan.columns).filter((c) => c.content === content && choicesFor(c, plan.construction).some((key) => c.own?.[key] !== undefined)).length
  return n ? ` · ${n === 1 ? '1 hueco va distinto' : `${n} huecos van distinto`}` : ''
}

const doorsOf = (plan: CabinetPlan) => frontedCells(plan).filter((c) => c.content === 'door').length
/** The doors as they are cut and hung: a cell can take two leaves, so «2 puertas» in two cells of two is four. */
function doorsLine(plan: CabinetPlan): string {
  const [leaves, cells] = [doorLeavesAsked(plan), doorsOf(plan)]
  const kind = agreeing(leaves, lower(words.doors.options[plan.construction.doors]))
  return `${counted(leaves, 'puerta', 'puertas')} ${kind}${leaves === cells ? '' : ` en ${counted(cells, 'hueco', 'huecos')}`}`
}
const drawersOf = (plan: CabinetPlan) => leafCells(plan.columns).filter((c) => c.content === 'drawer').length
const words = CABINET_LABELS.construction
/** «Sobrepuestas» says many; one door is «sobrepuesta». */
const agreeing = (n: number, plural: string) => (n === 1 ? plural.replace(/s$/, '') : plural)

/** A cabinet seen from outside, and its cells inside, which the interior view edits board by board. */
export const CABINET_PARTS: Parts<CabinetPlan> = {
  list: [
    sizePart(),
    woodPart(),
    assemblyPart(),
    {
      id: 'base',
      name: 'Base',
      side: 'outside',
      fields: ['base', 'kick', 'legHeight', 'legStyle', 'wallMounted'],
      joints: ['base'],
      jointsTitle: 'Uniones de la base',
      summary: (p) => `${p.base === 'legs' ? `Sobre ${LEANING_LEG_STYLE_LABELS[p.legStyle ?? 'straight'].phrase} de ${p.legHeight} mm` : p.base === 'kick' && p.kick === 'kitchen' ? 'Con zoclo de cocina' : CABINET_LABELS.base[p.base].option}${p.wallMounted ? ', anclado al muro' : ''}`,
    },
    {
      id: 'body',
      name: 'Cuerpo',
      side: 'outside',
      fields: ['construction.top', 'construction.back'],
      joints: ['body', 'back'],
      jointsTitle: 'Uniones del cuerpo y la trasera',
      summary: ({ construction: c }) => `Techo ${c.top === 'between' ? 'entre laterales' : 'encima'}${c.top === 'fingers' ? ', esquinas de dedos' : ''}, ${c.back === 'nailed' ? 'trasera clavada' : 'sin trasera'}`,
    },
    {
      id: 'doors',
      name: 'Puertas',
      side: 'outside',
      fields: ['construction.doors', 'construction.fronts', 'construction.hinges', 'construction.pulls'],
      joints: [],
      summary: (p) => (doorsOf(p) ? `${doorsLine(p)}${p.construction.fronts === 'grooved' ? ', ranuradas' : ''}${ownWay(p, 'door')}` : 'Sin puertas: agrégalas en los huecos'),
    },
    {
      id: 'drawers',
      name: 'Cajones',
      side: 'outside',
      fields: ['construction.drawerFronts', 'construction.drawerCorners', 'drawerFingers'],
      alsoShows: ['construction.fronts', 'construction.pulls'],
      joints: ['drawers'],
      jointsTitle: 'Uniones de las cajas de los cajones',
      summary: (p) => (drawersOf(p) ? `${counted(drawersOf(p), 'cajón', 'cajones')}, frentes ${lower(words.drawerFronts.options[p.construction.drawerFronts])}${ownWay(p, 'drawer')}` : 'Sin cajones: agrégalos en los huecos'),
    },
    {
      id: 'cells',
      name: 'Huecos y repisas',
      side: 'inside',
      fields: ['construction.shelves'],
      joints: [],
      summary: (p) => `${counted(leafCells(p.columns).filter((c) => c.content !== 'void').length, 'hueco', 'huecos')}, repisas ${lower(words.shelves.options[p.construction.shelves])}`,
    },
  ],
  ofPiece(piece) {
    if (piece.role === 'door') return 'doors'
    if (piece.role.startsWith('drawer-')) return 'drawers'
    if (piece.role === 'kick' || piece.role === 'apron' || piece.id.startsWith('leg') || piece.id.startsWith('bottom-support')) return 'base'
    if (piece.role === 'side' || piece.role === 'back' || /^(top|bottom|hanging-rail)(-\d+)?$/.test(piece.id)) return 'body'
    return null
  },
}
