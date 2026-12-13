import { ASSUMPTIONS } from '../../domain/assumptions'
import type { Geometry } from '../../domain/design/resolve'
import { CABINET_LABELS, cellOptions, choicesFor, doorsIn, pullsIn, SLIDING_HINT, type CabinetPlan, type CellChoice, type PlanCell } from '../../domain/furniture/modules/cabinet'
import { addColumn, cellAt, cellLayout, chooseInCell, contentAt, refusalOf, refusedContents, joinCells, joinSides, removeColumn, resizeCell, splitCell, type CellPath, type JoinSide } from '../../domain/furniture/modules/cabinetCells'
import { Chip } from '../system/components'
import { Input } from '../system/Field'
import { useStore } from '../store'
import { CELL_DIAGRAMS, OPTION_DIAGRAMS } from './OptionDiagrams'
import { OptionCards, Stepper } from './PlanControls'
import { useState, type ReactNode } from 'react'

// The chosen cell of the interior view takes the panel, like a chosen piece: what it holds, and how to cut or join it.

const JOIN_WORDS: Record<JoinSide, string> = { up: 'Con el de arriba', down: 'Con el de abajo', left: 'Con el de la izquierda', right: 'Con el de la derecha' }

/** A void goes only at an end of one of the furniture's own columns. */
const canBeVoid = (plan: CabinetPlan, path: CellPath) => path.length === 2 && plan.columns[path[0]].cells.length > 1 && (path[1] === 0 || path[1] === plan.columns[path[0]].cells.length - 1)

const BACKS = OPTION_DIAGRAMS['construction.back']
/** What a cell takes from the furniture, drawn fainter than a choice of its own. */
const inheritedDrawing = (drawing: ReactNode) => <span className="block opacity-60">{drawing}</span>

/** One side of the cell in mm. It is typed whole and applied on leaving the field or Enter; with no line beside the cell on that side there is nothing to move, and it only reads. */
function SizeField({ label, mm, resize, onResize }: { label: string; mm: number; resize: (mm: number) => CabinetPlan | null; onResize: (plan: CabinetPlan) => void }) {
  const [typed, setTyped] = useState(String(mm))
  const fixed = resize(mm) === null
  const apply = () => {
    const asked = Math.round(Number(typed))
    const next = asked > 0 && asked !== mm ? resize(asked) : null
    if (next) onResize(next)
    else setTyped(String(mm))
  }
  return (
    <label className="flex items-center gap-1.5 text-sm text-graphite-2">
      {label}
      {fixed ? (
        <span className="numerals font-mono">{mm} mm</span>
      ) : (
        <Input size="sm" type="number" inputMode="numeric" unit="mm" value={typed} onChange={(e) => setTyped(e.target.value)} onBlur={apply} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} aria-label={`${label} del hueco en milímetros`} className="w-28 text-right" />
      )}
    </label>
  )
}

export function CellSheet({ plan, path, geo }: { plan: CabinetPlan; path: CellPath; geo: Geometry }) {
  const editPlan = useStore((s) => s.editPlan)
  const selectCell = useStore((s) => s.selectCell)
  const cell = cellAt(plan, path)
  if (!cell) return null
  const rect = cellLayout(plan, geo.boxes)?.cells.find((c) => c.path.join('.') === path.join('.'))
  const change = (patch: Partial<PlanCell>) => {
    const next = structuredClone(plan)
    const target = cellAt(next, path)!
    Object.assign(target, patch)
    for (const key of ['back', 'own', 'rod', 'cable'] as const) if (key in patch && patch[key] === undefined) delete target[key]
    editPlan(next)
  }
  const choose = (content: PlanCell['content']) => {
    const next = contentAt(plan, path, content)
    if (next) editPlan(next)
  }
  const cut = (direction: 'columns' | 'rows', n: number) => {
    const next = splitCell(plan, path, direction, n)
    if (!next) return
    editPlan(next)
    selectCell(cellAt(next, path) ? path : [...path, 0, 0])
  }
  const join = (side: JoinSide) => {
    const r = joinCells(plan, path, side)
    if (!r) return
    editPlan(r.plan)
    selectCell(r.path)
  }
  const widen = (side: 'left' | 'right') => {
    const r = addColumn(plan, path, side)
    if (!r) return
    editPlan(r.plan)
    selectCell(r.path)
  }
  const removal = removeColumn(plan, path)
  /** Why the rules refuse what a control would build; null when they take it, it builds nothing, or the plan is refused already and the control is not the cause. */
  const refusedNow = refusalOf(plan) !== null
  const why = (next: CabinetPlan | null | undefined) => (next && !refusedNow ? refusalOf(next) : null)
  const reasons = (all: (string | null)[]) => [...new Set(all.filter((w) => w !== null))].map((w) => (
    <p key={w} className="text-xs text-graphite-2">
      {w}
    </p>
  ))
  const cuts = ([['columns', 2, '2 columnas'], ['columns', 3, '3 columnas'], ['rows', 2, '2 filas'], ['rows', 3, '3 filas']] as const).map(([direction, n, label]) => ({ direction, n, label, refused: why(splitCell(plan, path, direction, n)) }))
  const narrow = () => {
    if (!removal || 'refused' in removal) return
    editPlan(removal.plan)
    selectCell(removal.path)
  }
  const voidable = canBeVoid(plan, path)
  const contents = (Object.entries(CABINET_LABELS.cell) as [PlanCell['content'], string][]).filter(([id]) => id !== 'void' || voidable || cell.content === 'void')
  const refused = refusedContents(plan, path, contents.map(([id]) => id))
  const own = (key: CellChoice, value: string) => {
    const next = chooseInCell(plan, path, key, value === 'inherit' ? undefined : (value as CabinetPlan['construction'][typeof key]))
    if (next) editPlan(next)
  }
  const inherited = plan.construction.back === 'nailed' ? 'con trasera' : 'sin trasera'
  const build = (patch: Partial<CabinetPlan['construction']>) => editPlan({ ...plan, construction: { ...plan.construction, ...patch } })
  const { drawerFronts } = CABINET_LABELS.construction
  const sides = joinSides(plan, path)
  const narrowToSlide = !!rect && doorsIn(plan.construction, cell) === 'sliding' && rect.x1 - rect.x0 < ASSUMPTIONS.sliding.narrowOpening

  return (
    <section aria-label="Hueco elegido">
      <div className="flex flex-col gap-5 p-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg leading-tight font-semibold">Hueco elegido</h2>
            {rect && (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                {(['width', 'height'] as const).map((side) => {
                  const mm = Math.round(side === 'width' ? rect.x1 - rect.x0 : rect.y1 - rect.y0)
                  return <SizeField key={`${side}-${mm}`} label={side === 'width' ? 'Ancho' : 'Alto'} mm={mm} resize={(asked) => resizeCell(plan, geo.boxes, path, side, asked)} onResize={editPlan} />
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-sm text-graphite-2">Qué lleva</span>
          <OptionCards label="Qué lleva" value={cell.content} options={contents} diagrams={CELL_DIAGRAMS.content} refused={refused} onChange={(v) => choose(v as PlanCell['content'])} />
          {[...new Set(Object.values(refused))].map((why) => (
            <p key={why} className="text-xs text-graphite-2">
              {why}
            </p>
          ))}
          {!voidable && cell.content !== 'void' && <p className="text-xs text-graphite-2">«Vacío» va en el hueco de arriba o de abajo de una columna, para que esa columna no llegue al piso o al techo.</p>}
        </div>
        {(cell.content === 'open' || cell.content === 'door') && (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-graphite-2">Adentro</span>
            <OptionCards label="Qué lleva adentro" value={cell.rod ? 'rod' : 'shelves'} options={[['shelves', 'Repisas'], ['rod', 'Tubo para colgar']]} diagrams={CELL_DIAGRAMS.inside} onChange={(v) => change(v === 'rod' ? { rod: true, shelves: 0 } : { rod: undefined })} />
            {cell.rod ? (
              <p className="text-xs text-graphite-2">Un tubo de costado a costado, bajo el techo del hueco, con una brida en cada lado. Se compra y se corta al ancho; no sale del triplay.</p>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-graphite-2">Repisas adentro</span>
                <Stepper label="repisas" value={cell.shelves ?? 0} min={0} max={8} onChange={(shelves) => change({ shelves })} />
              </div>
            )}
          </div>
        )}
        {(cell.content === 'open' || cell.content === 'door') && (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-graphite-2">Pasacables</span>
            <OptionCards label="Pasacables" value={cell.cable ? 'yes' : 'no'} options={[['no', 'Sin pasacables'], ['yes', 'Con pasacables']]} diagrams={CELL_DIAGRAMS.cable} onChange={(v) => change({ cable: v === 'yes' ? true : undefined })} />
            {cell.cable && <p className="text-xs text-graphite-2">Un barreno en la trasera, al fondo del hueco, para sacar los cables de lo que va adentro. Donde no hay trasera no hace falta.</p>}
          </div>
        )}
        {cell.content === 'chest' && (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-graphite-2">Piso del baúl</span>
            <OptionCards label="Piso del baúl" value={cell.shelves ? 'raised' : 'floor'} options={[['raised', 'A media altura'], ['floor', 'Hasta abajo']]} diagrams={CELL_DIAGRAMS.chestFloor} onChange={(v) => change({ shelves: v === 'raised' ? 1 : 0 })} />
            <p className="text-xs text-graphite-2">Abre por arriba, con bisagra de piano y compás: su tapa es el piso del hueco abierto de encima, o la cubierta si todas las columnas terminan en baúl.</p>
          </div>
        )}
        {cell.content === 'drawer' && (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-graphite-2">Frente del cajón</span>
            <OptionCards label="Frentes de cajón" value={plan.construction.drawerFronts} options={Object.entries(drawerFronts.options)} diagrams={CELL_DIAGRAMS.drawerFronts} onChange={(v) => build({ drawerFronts: v as CabinetPlan['construction']['drawerFronts'] })} />
            <p className="text-xs text-graphite-2">Cambia los frentes de todos los cajones del mueble.</p>
          </div>
        )}
        {choicesFor(cell, plan.construction).map((key) => {
          const { label, options } = CABINET_LABELS.construction[key]
          const ofFurniture = key === 'pulls' ? pullsIn(plan.construction, cell) : plan.construction[key]
          // A single leaf is drawn as one: the furniture's drawing of hinges is of two doors.
          const drawn: Record<string, ReactNode> = key === 'hinges' && (cell.doors ?? 1) === 1 ? { ...OPTION_DIAGRAMS['construction.hinges'], ...CELL_DIAGRAMS.hinges } : OPTION_DIAGRAMS[`construction.${key}`]
          return (
            <div key={key} className="flex flex-col gap-2">
              <span className="text-sm text-graphite-2">{label}</span>
              <OptionCards
                label={label}
                value={cell.own?.[key] ?? 'inherit'}
                options={[['inherit', `Como el mueble (${(options as Record<string, string>)[ofFurniture].toLowerCase()})`], ...Object.entries(options).filter(([id]) => cellOptions(key, plan.construction).includes(id))]}
                diagrams={{ ...drawn, inherit: inheritedDrawing(drawn[ofFurniture]) }}
                onChange={(v) => own(key, v)}
              />
              {key === 'doors' && <p className="text-xs text-graphite-2">Sobrepuestas o embutidas se elige para todo el mueble, en «Puertas».</p>}
              {key === 'doors' && doorsIn(plan.construction, cell) === 'sliding' && <p className="text-xs text-graphite-2">{SLIDING_HINT}</p>}
              {key === 'doors' && narrowToSlide && <p className="text-xs text-graphite-2">En un hueco de menos de {ASSUMPTIONS.sliding.narrowOpening / 10} cm, una corrediza deja poco paso: conviene una puerta abatible.</p>}
            </div>
          )
        })}
        {cell.content === 'door' && (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-graphite-2">Hojas</span>
            <OptionCards label="Hojas" value={String(cell.doors ?? 1)} options={[['1', '1 hoja'], ['2', '2 hojas']]} diagrams={CELL_DIAGRAMS.leaves} onChange={(v) => change({ doors: Number(v) })} />
          </div>
        )}
        {cell.content !== 'void' && (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-graphite-2">Trasera</span>
<OptionCards
              label="Trasera"
              value={cell.back === undefined ? 'inherit' : String(cell.back)}
              options={[['inherit', `Como el mueble (${inherited})`], ['true', 'Con trasera'], ['false', 'Sin trasera']]}
              diagrams={{ inherit: inheritedDrawing(BACKS[plan.construction.back]), true: BACKS.nailed, false: BACKS.none }}
              onChange={(v) => change({ back: v === 'inherit' ? undefined : v === 'true' })}
            />
          </div>
        )}

        <div className="flex flex-col gap-2">
          <span className="text-sm text-graphite-2">Dividir</span>
          <div className="flex flex-wrap gap-2">
            {cuts.map(({ direction, n, label, refused }) => (
              <Chip key={label} onClick={() => cut(direction, n)} disabled={!!refused}>
                {label}
              </Chip>
            ))}
          </div>
          {reasons(cuts.map((c) => c.refused))}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-graphite-2">Juntar</span>
          {sides.length ? (
            <div className="flex flex-wrap gap-2">
              {sides.map((side) => (
                <Chip key={side} onClick={() => join(side)} disabled={!!why(joinCells(plan, path, side)?.plan)}>
                  {JOIN_WORDS[side]}
                </Chip>
              ))}
            </div>
          ) : (
            <p className="text-xs text-graphite-2">Nada que juntar: este hueco no salió de dividir uno junto a él.</p>
          )}
          {reasons(sides.map((side) => why(joinCells(plan, path, side)?.plan)))}
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-sm text-graphite-2">Columna entera del mueble</span>
          <div className="flex flex-wrap gap-2">
            <Chip onClick={() => widen('left')} disabled={!!why(addColumn(plan, path, 'left')?.plan)}>
              Agregar a la izquierda
            </Chip>
            <Chip onClick={() => widen('right')} disabled={!!why(addColumn(plan, path, 'right')?.plan)}>
              Agregar a la derecha
            </Chip>
            <Chip onClick={narrow} disabled={!removal || 'refused' in removal}>
              Quitar esta columna
            </Chip>
          </div>
          {path.length > 2 && <p className="text-xs text-graphite-2">Este hueco está dentro de uno dividido: aquí se agrega o se quita la columna del mueble que lo contiene, de abajo hasta arriba.</p>}
          {reasons((['left', 'right'] as const).map((side) => why(addColumn(plan, path, side)?.plan)))}
          {removal && 'refused' in removal && <p className="text-xs text-graphite-2">No se puede quitar: {removal.refused}</p>}
        </div>
      </div>
    </section>
  )
}
