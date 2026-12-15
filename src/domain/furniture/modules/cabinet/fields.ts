import { assemblyFields, needsKnockDown } from '../assembly'
import { HOW_TO_ANCHOR, LEG_HEIGHT_RANGE, PLAN_MEASURE } from '../common'
import { edgeBandingField } from '../edgeBanding'
import { choice, custom, fromLabels, material, note, number, numbers, optionsOf, section, stepper, yesNo, type FieldSpec } from '../fields'
import { DEFAULT_FINGERS, FINGERS_RANGE } from '../fingerJoints'
import { LEANING_LEG_STYLE_LABELS, legStyleField } from '../legs'
import { CABINET_LABELS, hasCell, leafCells, pullsShown, shown, type CabinetConstruction, type CabinetPlan } from './schema'

const withSize = (plan: CabinetPlan, size: Partial<CabinetPlan['dimensions']>): CabinetPlan => ({ ...plan, dimensions: { ...plan.dimensions, ...size } })

const PULLS_UNSAID = 'Sin elegir, llevan muesca los frentes embutidos, que no tienen de dónde jalarse; los sobrepuestos se jalan del canto.'

/** A choice with nothing to decide stays out of the form. */
const VISIBLE_WHEN: Partial<Record<keyof CabinetConstruction, (p: CabinetPlan) => boolean>> = {
  doors: (p) => hasCell(p, (x) => x.content === 'door'),
  drawerFronts: (p) => hasCell(p, (x) => x.content === 'drawer'),
  shelves: (p) => hasCell(p, (x) => x.content === 'open' || x.content === 'door'),
  fronts: (p) => hasCell(p, (x) => x.content === 'door' || x.content === 'drawer'),
  hinges: (p) => p.construction.doors !== 'sliding' && hasCell(p, (x) => x.content === 'door' && (x.doors ?? 1) < 2),
  pulls: (p) => hasCell(p, (x) => x.content === 'door' || x.content === 'drawer'),
  drawerCorners: (p) => hasCell(p, (x) => x.content === 'drawer'),
}

/** One choice per way of building it, in the order of its labels. */
const constructionFields = (Object.keys(CABINET_LABELS.construction) as (keyof CabinetConstruction)[]).map((key) =>
  choice<CabinetPlan, string>({
    key: `construction.${key}`,
    label: CABINET_LABELS.construction[key].label,
    options: optionsOf(CABINET_LABELS.construction[key].options),
    hints: (CABINET_LABELS.construction[key] as { hints?: Record<string, string> }).hints,
    phrases: (CABINET_LABELS.construction[key] as { phrases?: Record<string, string> }).phrases,
    get: (p) => shown(p, key),
    set: (p, value) => ({ ...p, construction: { ...p.construction, [key]: value } }),
    // Nothing to open, nothing to choose.
    visibleWhen: VISIBLE_WHEN[key],
  }),
)

/** A cabinet's plan: its measures, how it is built and its grid of columns and cells, which has a component of its own. */
export const cabinetFields: FieldSpec<CabinetPlan>[] = [
  section('Medidas', [
    numbers(3, [
      number({ key: 'dimensions.height', label: 'Alto', ...PLAN_MEASURE, lockedByDefault: true, get: (p) => p.dimensions.height, set: (p, height) => withSize(p, { height }) }),
      number({ key: 'dimensions.width', label: 'Ancho', ...PLAN_MEASURE, lockedByDefault: true, get: (p) => p.dimensions.width, set: (p, width) => withSize(p, { width }) }),
      number({ key: 'dimensions.depth', label: 'Fondo', ...PLAN_MEASURE, get: (p) => p.dimensions.depth, set: (p, depth) => withSize(p, { depth }) }),
    ]),
  ]),
  section('Cómo se arma', [
    material({ key: 'material', label: 'Triplay', use: 'carcass', get: (p) => p.material, set: (p, material) => ({ ...p, material }) }),
    edgeBandingField<CabinetPlan>(),
    choice({ key: 'base', label: 'Base', ...fromLabels(CABINET_LABELS.base), get: (p) => p.base, set: (p, base) => ({ ...p, base }) }),
    choice<CabinetPlan, NonNullable<CabinetPlan['kick']>>({ key: 'kick', label: 'Zoclo', ...fromLabels(CABINET_LABELS.kick), visibleWhen: (p) => p.base === 'kick', get: (p) => p.kick ?? 'low', set: (p, kick) => ({ ...p, kick }) }),
    numbers(2, [number({ key: 'legHeight', label: 'Alto de las patas', part: 'Patas', min: LEG_HEIGHT_RANGE.min, max: LEG_HEIGHT_RANGE.max, get: (p) => p.legHeight, set: (p, legHeight) => ({ ...p, legHeight }) })], (p) => p.base === 'legs'),
    legStyleField((p) => p.base === 'legs', LEANING_LEG_STYLE_LABELS),
    yesNo({ key: 'wallMounted', label: 'Anclado al muro', lockedByDefault: true, hints: { yes: `Confirma si el muro evita el vuelco o sostiene el mueble colgado. Con patas o zoclo, el piso sostiene el peso. ${HOW_TO_ANCHOR}` }, get: (p) => p.wallMounted, set: (p, wallMounted) => ({ ...p, wallMounted }) }),
    note('Lleva un listón bajo el techo para fijarse al muro. La guía indica si la instalación es colgada o antivuelco; confirma la fijación para esa función y para tu muro.', (p) => p.wallMounted && p.base === 'floor' && !leafCells(p.columns).some((c) => c.content === 'void'), 'wallMounted'),
    ...constructionFields,
    note(PULLS_UNSAID, (p) => p.construction.pulls === undefined && pullsShown(p) === 'notch', 'construction.pulls'),
    stepper({ key: 'drawerFingers', label: 'Dedos por esquina', ariaLabel: 'dedos por esquina del cajón', min: FINGERS_RANGE.min, max: FINGERS_RANGE.max, visibleWhen: (p) => p.construction.top === 'fingers' || (p.construction.drawerCorners === 'fingers' && hasCell(p, (x) => x.content === 'drawer')), get: (p) => p.drawerFingers ?? DEFAULT_FINGERS, set: (p, drawerFingers) => ({ ...p, drawerFingers }) }),
  ]),
  custom({ key: 'columns', component: 'cabinetColumns', label: 'Columnas y huecos', get: (p) => p.columns, set: (p, columns) => ({ ...p, columns }) }),
  section('Armado', [
    ...assemblyFields<CabinetPlan>(),
    note('Este mueble llega armado a su lugar: se pega entero y no lleva herraje.', (p) => !!p.assembly && p.assembly !== 'glued' && !needsKnockDown(p.dimensions), 'assembly'),
    note('Este mueble no llega armado a su lugar (no pasa la puerta, no se puede parar bajo el techo o no da vuelta en una escalera): se desarma tablero por tablero.', (p) => !!p.assembly && p.assembly !== 'glued' && needsKnockDown(p.dimensions), 'assembly'),
    note('Pegado, este mueble no llega armado a su lugar (no pasa la puerta, no se puede parar bajo el techo o no da vuelta en una escalera): ármalo donde va a quedar, o hazlo desarmable.', (p) => (!p.assembly || p.assembly === 'glued') && needsKnockDown(p.dimensions), 'assembly'),
  ]),
]
