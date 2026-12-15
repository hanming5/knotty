import { CaretRight } from '@phosphor-icons/react'
import { useEffect, useState, type ReactNode } from 'react'
import type { Geometry } from '../../domain/design/resolve'
import type { CabinetPlan } from '../../domain/furniture/modules/cabinet'
import { cellPaths, type CellPath } from '../../domain/furniture/modules/cabinetCells'
import { moduleOf, type FurniturePlan } from '../../domain/furniture/modules/plan'
import { partName } from '../../domain/furniture/modules/parts'
import { currentDesign, type DesignState } from '../../domain/session/state'
import { Button } from '../system/components'
import { ErrorText, Select } from '../system/Field'
import { draftOf, useStore, type EditSide } from '../store'
import { CellSheet } from './CellSheet'
import { DraftBar } from './DraftBar'
import { OutsideList } from './OutsideList'
import { PartsList } from './PartsList'

// The panel while the furniture is edited from one side (UI-74): its parts, the chosen one, what is not applied yet, and the way out.

const TITLE: Record<EditSide, string> = { outside: 'Editar por fuera', inside: 'Editar por dentro' }
const ROOT: Record<EditSide, string> = { outside: 'Por fuera', inside: 'Por dentro' }

/** Where the person is, each step a way one level up; the last one is where they are. */
function Breadcrumbs({ steps }: { steps: { label: string; up?: () => void; repeated?: boolean }[] }) {
  return (
    <nav aria-label="Dónde estás" className="min-w-0 flex-1">
      <ol className="flex min-w-0 flex-wrap items-center gap-x-1 font-display text-base font-semibold uppercase">
        {steps.map((step, i) => (
          <li key={i} className={`min-w-0 items-center gap-1 ${step.repeated ? 'hidden sm:flex' : 'flex'}`}>
            {i > 0 && <CaretRight className="shrink-0 text-graphite-2" aria-hidden />}
            {step.up ? (
              <button type="button" onClick={step.up} className="relative min-h-11 truncate px-1 text-graphite-2 underline-offset-2 before:absolute before:-inset-y-1 before:content-[''] hover:text-graphite hover:underline">
                {step.label}
              </button>
            ) : (
              <span aria-current="page" className="truncate px-1 font-medium">
                {step.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}

function cellLabel(path: CellPath): string {
  const [column, row, ...inside] = path
  const here = `Columna ${column + 1} · Hueco ${row + 1}`
  return inside.length ? `${here} / ${cellLabel(inside)}` : here
}

/** `strip`: the steps are on the strip above the stage (UI-93), so the panel shows only the open step, and the way out is in the header. */
export function EditPanel({ state, side, plan, applied, geo, pieceSheet, exitInPanel, strip = false }: { state: DesignState; side: EditSide; plan: FurniturePlan | null; applied: FurniturePlan | null; geo: Geometry | null; pieceSheet: ReactNode; exitInPanel: boolean; strip?: boolean }) {
  const edit = useStore((s) => s.edit)
  const apply = useStore((s) => s.applyPlanDraft)
  const draft = useStore(draftOf)
  const discard = useStore((s) => s.discardPlanDraft)
  const cell = useStore((s) => s.cell)
  const part = useStore((s) => s.part)
  const selection = useStore((s) => s.selection)
  const select = useStore((s) => s.select)
  const selectPart = useStore((s) => s.selectPart)
  const selectCell = useStore((s) => s.selectCell)
  const asking = useStore((s) => s.leaving)
  const leave = useStore((s) => s.leave)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) leave()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const spec = part && plan ? moduleOf(plan).parts.list.find((p) => p.id === part.id) : undefined
  const piece = pieceSheet && selection ? currentDesign(state).pieces.find((p) => p.id === selection) : undefined
  const toRoot = () => {
    select(null)
    selectPart(null)
    selectCell(null)
  }
  const steps = [
    { label: ROOT[side], up: spec || cell || piece ? toRoot : undefined },
    ...(spec && plan ? [{ label: partName(spec, plan), up: piece || cell ? () => (select(null), selectCell(null)) : undefined }] : []),
    ...(side === 'inside' && cell ? [{ label: 'Hueco elegido', repeated: true }] : []),
    ...(piece ? [{ label: piece.name }] : []),
  ]

  const cells = side === 'inside' && plan?.kind === 'cabinet' && geo && !pieceSheet ? cellPaths(plan as CabinetPlan) : []
  const body = (() => {
    if (pieceSheet) return pieceSheet
    if (side === 'inside' && cell && plan?.kind === 'cabinet' && geo) return <CellSheet plan={plan as CabinetPlan} path={cell} geo={geo} />
    // An open part shows inside its step in the list (UI-92), so the list stays visible.
    if (side === 'outside') return <OutsideList state={state} geo={geo} strip={strip} />
    return plan ? <PartsList state={state} plan={plan} side="inside" geo={geo} /> : null
  })()

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-bone/60" aria-label={TITLE[side]}>
      <h2 className="sr-only">{TITLE[side]}</h2>
      {/* On the strip the open step is named in the panel and the way out is in the header; the trail only comes back for a piece. */}
      {(!strip || piece) && (
        // When the trail wraps on a phone, its last line keeps clear of the rule, so it never reads as the first row of the panel.
        <div className="flex min-h-11 shrink-0 items-center gap-2 border-b-2 border-graphite pb-1.5 pl-3 lg:pr-4">
          <Breadcrumbs steps={steps} />
          {exitInPanel && (
            <Button variant="action" className="shrink-0 px-3 text-base" onClick={() => leave()}>
              Terminar de editar
            </Button>
          )}
        </div>
      )}
      {/* A heading brought into view stops below the rule, not half under it. */}
      <div className={`flex-1 scroll-pt-3 overflow-y-auto ${asking ? 'min-h-0' : 'min-h-32'}`}>
        {cells.length > 0 && (
          <div className="border-b border-line px-4 py-3">
            <Select
              aria-label="Elegir hueco"
              value={cell?.join('.') ?? ''}
              onChange={(e) => selectCell(cells.find((path) => path.join('.') === e.target.value) ?? null)}
            >
              <option value="">Todos los huecos</option>
              {cells.map((path) => <option key={path.join('.')} value={path.join('.')}>{cellLabel(path)}</option>)}
            </Select>
          </div>
        )}
        {body}
      </div>
      {asking ? (
        <div className="flex flex-col gap-3 border-t border-line bg-paper p-4" role="alertdialog" aria-label="Cambios sin aplicar">
          <p className="text-sm font-medium">Tienes cambios sin aplicar</p>
          {error && <ErrorText>{error}</ErrorText>}
          {draft?.notes.map((note) => (
            <p key={note} className="text-xs text-graphite-2">
              {note}
            </p>
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              className="flex-1"
              onClick={() => {
                const r = apply()
                if (!r.ok) return setError(r.message)
                edit(null)
              }}
            >
              Aplicar y salir
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                discard()
                edit(null)
              }}
            >
              Descartar
            </Button>
            <Button variant="ghost" onClick={() => leave(false)}>
              Seguir editando
            </Button>
          </div>
        </div>
      ) : (
        applied && (
          <div className="max-h-[45%] shrink-0 overflow-y-auto border-t border-line p-1 empty:hidden sm:p-3">
            <DraftBar applied={applied} />
          </div>
        )
      )}
    </section>
  )
}
