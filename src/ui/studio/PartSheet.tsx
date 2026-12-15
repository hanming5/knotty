import { ArrowRight } from '@phosphor-icons/react'
import type { Design } from '../../domain/design/schema'
import type { DesignState } from '../../domain/session/state'
import { FinishSection } from './FinishSection'
import { FittingsSection } from './Fittings'
import { CABINET_LABELS, type CabinetPlan } from '../../domain/furniture/modules/cabinet'
import type { FieldSpec } from '../../domain/furniture/modules/fields'
import { DEFAULT_FINGERS, FINGERS_RANGE } from '../../domain/furniture/modules/fingerJoints'
import { partName, type PartSpec } from '../../domain/furniture/modules/parts'
import { moduleOf, type FurniturePlan } from '../../domain/furniture/modules/plan'
import { Button } from '../system/components'
import { draftOf, useStore } from '../store'
import type { Geometry } from '../../domain/design/resolve'
import { EdgesSection } from './Edges'
import { JointsSection } from './Joints'
import { PlanFields } from './PlanFields'
import { OPTION_DIAGRAMS } from './OptionDiagrams'
import { OptionCards, Stepper } from './PlanControls'
import { StepTitle } from './StepStrip'

// A part of the furniture, opened from the list or by touching it (UI-39): its choices go to the plan's draft, its joints change at once.

/** The form's fields that belong to the part, keeping a group of measures whole so it keeps its rule for showing. */
function fieldsOf<P>(fields: FieldSpec<P>[], keys: string[]): FieldSpec<P>[] {
  return fields.flatMap((f): FieldSpec<P>[] => {
    if (f.type === 'section') return fieldsOf(f.fields as FieldSpec<P>[], keys)
    if (f.type === 'numbers') return f.fields.some((n) => keys.includes(n.key)) ? [f] : []
    if (f.type === 'note') return f.about && keys.includes(f.about) ? [f] : []
    return 'key' in f && keys.includes(f.key) ? [f] : []
  })
}

const flatFields = <P,>(fields: FieldSpec<P>[]): { key: string; label: string }[] =>
  fields.flatMap((f) => (f.type === 'section' || f.type === 'numbers' ? flatFields(f.fields as FieldSpec<P>[]) : 'key' in f && 'label' in f ? [{ key: f.key, label: f.label }] : []))

/** On screen the top's place and its corners are two choices (UI-69); the plan still keeps them in one. */
function TopChoices({ plan }: { plan: CabinetPlan }) {
  const editPlan = useStore((s) => s.editPlan)
  const top = plan.construction.top
  const set = (value: CabinetPlan['construction']['top']) => editPlan({ ...plan, construction: { ...plan.construction, top: value } })
  const { options } = CABINET_LABELS.construction.top
  const drawn = OPTION_DIAGRAMS['construction.top']
  return (
    <>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-graphite-2">Techo</span>
        <OptionCards label="Techo" value={top === 'fingers' ? 'over' : top} options={[['between', options.between], ['over', options.over]]} diagrams={drawn} onChange={(v) => set(v as 'between' | 'over')} />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-graphite-2">Esquinas del techo</span>
        <OptionCards label="Esquinas del techo" value={top === 'fingers' ? 'fingers' : 'joint'} options={[['joint', 'Con la unión del casco'], ['fingers', 'De dedos']]} diagrams={{ joint: top === 'between' ? drawn.between : drawn.over, fingers: drawn.fingers }} onChange={(v) => set(v === 'fingers' ? 'fingers' : 'over')} />
        {top === 'fingers' && (
          <>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-graphite-2">Dedos por esquina</span>
              <Stepper label="dedos por esquina" value={plan.drawerFingers ?? DEFAULT_FINGERS} min={FINGERS_RANGE.min} max={FINGERS_RANGE.max} onChange={(drawerFingers) => editPlan({ ...plan, drawerFingers })} />
            </div>
            <p className="text-xs text-graphite-2">Con dedos, las dos tablas llegan a la esquina y el techo va encima de los laterales. Los cajones de dedos usan el mismo número.</p>
          </>
        )}
      </div>
    </>
  )
}

/** `number`: the sheet is the open step of the strip (UI-93), titled as the strip names it. */
export function PartSheet({ state, plan, design, geo, part, inline = false, number }: { state: DesignState; plan: FurniturePlan; design: Design; geo?: Geometry | null; part: { id: string; piece: string | null }; inline?: boolean; number?: number }) {
  const editPlan = useStore((s) => s.editPlan)
  const select = useStore((s) => s.select)
  const draft = useStore(draftOf)
  const module = moduleOf(plan)
  const spec = (module.parts.list as PartSpec<FurniturePlan>[]).find((p) => p.id === part.id)
  if (!spec) return null
  // A cabinet's top is two choices on screen (UI-69), so its field is drawn apart.
  const cabinetTop = plan.kind === 'cabinet' && part.id === 'body'
  const keys = cabinetTop ? spec.fields.filter((k) => k !== 'construction.top') : spec.fields
  const fields = fieldsOf(module.fields as FieldSpec<FurniturePlan>[], [...keys, ...(spec.alsoShows ?? [])])
  // A field this part shares with another (a cabinet's pulls, for doors and drawers) says so.
  const sharedKeys = new Set([...(spec.alsoShows ?? []), ...module.parts.list.filter((p) => p.id !== spec.id).flatMap((p) => p.alsoShows ?? []).filter((k) => spec.fields.includes(k))])
  const shared = flatFields(fields).filter((f) => sharedKeys.has(f.key)).map((f) => `«${f.label}»`)
  const piece = part.piece ? design.pieces.find((p) => p.id === part.piece) : undefined
  return (
    <section className={inline ? 'flex flex-col' : 'flex h-full min-h-0 flex-col'} aria-label={partName(spec, plan)}>
      <div className={inline ? 'flex flex-col gap-5 p-4' : 'flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4'}>
        {number !== undefined && <StepTitle number={number} name={partName(spec, plan)} />}
        {/* Inside its step, the step's row already names the part. */}
        {((!inline && number === undefined) || piece) && (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            {!inline && number === undefined && <h2 className="font-display text-lg leading-tight font-semibold">{partName(spec, plan)}</h2>}
            {piece && <p className="text-sm text-graphite-2">Tocaste {piece.name.toLowerCase()}</p>}
          </div>
          {piece && (
            <Button
              variant="ghost"
              className="min-h-11 shrink-0 px-3"
              onClick={() => select(piece.id)}
            >
              Esta pieza <ArrowRight />
            </Button>
          )}
        </div>
        )}
        {/* Edge profiles belong to one piece and change at once: the touched piece offers them in its part's step, not only behind «Esta pieza». */}
        {piece && geo?.boxes.has(piece.id) && <EdgesSection key={piece.id} design={design} geo={geo} piece={piece} editable={!draft && !state.proposal} title="Perfil de los cantos de esta pieza" />}
        {cabinetTop && <TopChoices plan={plan as CabinetPlan} />}
        <PlanFields module={{ ...module, fields } as typeof module} plan={plan} onChange={editPlan} />
        {part.id === 'wood' && <FinishSection state={state} />}
        {part.id === 'assembly' && <FittingsSection design={design} apart={'assembly' in plan && !!plan.assembly && plan.assembly !== 'glued'} />}
        {plan.kind === 'cabinet' && part.id === 'cells' && <p className="text-sm text-graphite-2">Elige un hueco en la lista o tócalo en el mueble para cambiar lo que lleva, dividirlo o juntarlo. Los huecos se cuentan de abajo hacia arriba. Arrastra los puntos de las líneas para moverlas.</p>}
        {shared.length > 0 && <p className="-mt-2 text-xs text-graphite-2">{shared.join(' y ')} {shared.length === 1 ? 'vale' : 'valen'} para todo el mueble: {spec.id === 'doors' ? 'cambian también los cajones' : 'cambian también las puertas'}.</p>}
        {spec.joints.length > 0 && <JointsSection design={design} only={spec.joints} title={spec.jointsTitle} />}
      </div>
    </section>
  )
}
