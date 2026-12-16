import { useState, type ComponentType, type ReactNode } from 'react'
import { TERMS, type TermKey } from '../glossary'
import { HelpButton, HelpPanel } from '../system/Help'
import { boardsFor } from '../../domain/materials/catalog'
import { isVisible, type CustomValues, type FieldSpec } from '../../domain/furniture/modules/fields'
import type { FurnitureModule } from '../../domain/furniture/modules/module'
import { useServices } from '../services'
import { Field, Input } from '../system/Field'
import { CabinetColumns } from './CabinetColumns'
import { OPTION_DIAGRAMS } from './OptionDiagrams'
import { LockToggle, OptionCards, Segmented, Stepper } from './PlanControls'

// Any plan as a form, drawn from the fields its module lists: no kind of furniture has a form of its own.

/** The components of the fields no generic control can draw. */
const CUSTOM: { [K in keyof CustomValues]: ComponentType<{ label: string; value: CustomValues[K]; onChange: (value: CustomValues[K], typed?: string) => void }> } = {
  cabinetColumns: CabinetColumns,
}

/** An emptied number shows as empty rather than 0, unless 0 is the minimum. */
/** What a typed measure breaks of its bounds, in words; null when it holds. */
export const outOfRange = (value: number, min?: number, max?: number) => {
  if ((min === undefined || value >= min) && (max === undefined || value <= max)) return null
  return min !== undefined && max !== undefined ? `Entre ${min} y ${max} mm.` : min !== undefined ? `Mínimo ${min} mm.` : `Máximo ${max} mm.`
}

const numberText = (value: number, min = 1) => (value || value === min ? value : '')

/** Which fields are locked for «Ahorrar material», and how to lock or free one; without it the form has no locks. */
export interface Locks {
  locked: (field: { key: string; lockedByDefault?: boolean }) => boolean
  toggle: (key: string, locked: boolean) => void
}

/** A change to the plan; `typed` is the key of the field when it was typed into, one character at a time. */
export type PlanChange<P> = (plan: P, typed?: string) => void

// A field's name heads its box, as on a printed form (UI-93): condensed capitals, ink.
const HEAD = 'flex items-center gap-1 font-display text-xl leading-tight font-semibold uppercase text-graphite'

/** The fields whose name is a trade word a beginner may not know, by key: their label carries the glossary's help. */
const FIELD_TERMS: Partial<Record<string, TermKey>> = { edges: 'edge', material: 'plywood', kick: 'kick', assembly: 'assembly' }

function Row({ label, lock, help, children }: { label: string; lock: ReactNode; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 text-sm">
      <span className={HEAD}>
        {lock}
        {label}
        {help}
      </span>
      {children}
    </div>
  )
}

function Control<P>({ field, plan, onChange, locks }: { field: FieldSpec<P>; plan: P; onChange: PlanChange<P>; locks?: Locks }) {
  const { catalog } = useServices()
  const [helpOpen, setHelpOpen] = useState(false)
  if (!isVisible(field, plan)) return null
  const termKey = 'key' in field ? FIELD_TERMS[field.key] : undefined
  const term = termKey ? TERMS[termKey] : null
  const help = term && <HelpButton term={term} open={helpOpen} onToggle={() => setHelpOpen((o) => !o)} />
  const helpPanel = term && helpOpen && <HelpPanel term={term} onClose={() => setHelpOpen(false)} />
  const lock = (f: { key: string; label: string; ariaLabel?: string; lockedByDefault?: boolean }) => {
    if (!locks) return null
    const locked = locks.locked(f)
    return <LockToggle locked={locked} name={f.ariaLabel ?? f.label} onToggle={() => locks.toggle(f.key, !locked)} />
  }
  switch (field.type) {
    case 'section':
      return (
        <section className="flex flex-col gap-2">
          <h3 className="border-b-2 border-graphite pb-1 font-display text-lg font-semibold uppercase">{typeof field.title === 'string' ? field.title : field.title(plan)}</h3>
          <Fields fields={field.fields} plan={plan} onChange={onChange} locks={locks} />
        </section>
      )
    case 'note':
      return <p className="text-sm leading-snug text-graphite-2">{field.text}</p>
    case 'numbers':
      return (
        <div className={`grid ${field.columns === 3 ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
          <Fields fields={field.fields} plan={plan} onChange={onChange} locks={locks} />
        </div>
      )
    case 'number':
      return (
        <Field
          error={outOfRange(field.get(plan), field.min, field.max)}
          label={
            <span className={HEAD}>
              {lock(field)}
              {field.label}
            </span>
          }
        >
          <Input type="number" inputMode="numeric" min={field.min} max={field.max} unit={field.unit} value={numberText(field.get(plan), field.min)} onChange={(e) => onChange(field.set(plan, Number(e.target.value)), field.key)} className="w-full text-xl" />
        </Field>
      )
    case 'choice': {
      const diagrams = OPTION_DIAGRAMS[field.key]
      const hint = field.hints?.[field.get(plan)]
      const control = { label: field.ariaLabel ?? field.label, value: field.get(plan), options: field.options, onChange: (v: string) => onChange(field.set(plan, v)) }
      return (
        <div className="flex flex-col gap-2">
          {diagrams ? (
            <>
              <span className={HEAD}>
                {lock(field)}
                {field.label}
                {help}
              </span>
              {helpPanel}
              <OptionCards {...control} diagrams={diagrams} />
            </>
          ) : (
            <>
              <Row label={field.label} lock={lock(field)} help={help}>
                <Segmented {...control} />
              </Row>
              {helpPanel}
            </>
          )}
          {hint && <p className="text-sm leading-snug text-graphite-2">{hint}</p>}
        </div>
      )
    }
    case 'material':
      return (
        <div className="flex flex-col gap-2">
          <Row label={field.label} lock={lock(field)} help={help}>
            <Segmented label={field.ariaLabel ?? field.label} value={field.get(plan)} options={boardsFor(catalog, field.use).map((m) => [m.id, `${m.thickness} mm`])} onChange={(v) => onChange(field.set(plan, v))} />
          </Row>
          {helpPanel}
        </div>
      )
    case 'stepper':
      return (
        <Row label={field.label} lock={lock(field)}>
          <Stepper label={field.ariaLabel ?? field.label} value={field.get(plan)} min={field.min} max={field.max} onChange={(v) => onChange(field.set(plan, v))} />
        </Row>
      )
    case 'custom': {
      const Custom = CUSTOM[field.component]
      return <Custom label={field.label} value={field.get(plan)} onChange={(v, typed) => onChange(field.set(plan, v), typed)} />
    }
    default:
      return field satisfies never
  }
}

function Fields<P>({ fields, plan, onChange, locks }: { fields: FieldSpec<P>[]; plan: P; onChange: PlanChange<P>; locks?: Locks }) {
  return fields.map((field, i) => <Control key={i} field={field} plan={plan} onChange={onChange} locks={locks} />)
}

/** A plan's form, from its module's fields. */
export function PlanFields<P extends { kind: string }, E = P>({ module, plan, onChange, locks, afterMeasures }: { module: FurnitureModule<P, E>; plan: P; onChange: PlanChange<P>; locks?: Locks; afterMeasures?: ReactNode }) {
  // Something that is not part of the plan goes right after the measures (or after the first section, when the module has none).
  const at = Math.max(0, module.fields.findIndex((f) => f.type === 'section' && f.title === 'Medidas')) + 1
  return (
    <>
      <Fields fields={module.fields.slice(0, at)} plan={plan} onChange={onChange} locks={locks} />
      {afterMeasures}
      <Fields fields={module.fields.slice(at)} plan={plan} onChange={onChange} locks={locks} />
    </>
  )
}
