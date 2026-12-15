import { named } from '../../application/named'
import { ArrowLeft, ArrowRight, GearSix, Minus, Plus } from '@phosphor-icons/react'
import { useId, useMemo, useRef, useState } from 'react'
import { lossOf } from '../spotlight/swap'
import { resolveGeometry } from '../../domain/design/resolve'
import { exampleDesign, type Base } from '../../domain/furniture/examples'
import { moduleOf, type FurniturePlan } from '../../domain/furniture/modules/plan'
import type { CabinetPlan } from '../../domain/furniture/modules/cabinet'
import { countLimits, quickCounts, setCount } from '../../domain/furniture/modules/cabinetCounts'
import type { QuickCountKind } from '../../domain/furniture/modules/module'
import { dimensionsOf, fitToSpace, summarizePlan } from '../../domain/furniture/quick'
import type { FinishId } from '../../domain/materials/finishes'
import { Scene } from '../scene/Scene'
import { SceneBoundary } from '../scene/SceneBoundary'
import { AppHeader } from '../shell/AppHeader'
import { useServices } from '../services'
import { useStore } from '../store'
import { ErrorText } from '../system/Field'
import { FinishSelect } from '../system/FinishSelect'
import { Button } from '../system/components'
import { axisNote, blocking, chosenExample, COUNT_LABELS, doorsDetail, isUnreadable, SPACE_AXES, spaceOf, summaryLines, type SpaceAxis } from './adjust'
import { sizeLine } from './catalog'
import { RoomLauncher } from '../room/RoomLauncher'
import { baseSource } from '../room/sources'

const NO_GHOSTS: string[] = []

// Panel titles in condensed capitals over an ink rule, as the Studio's panel prints them (UI-93).
const heading = 'border-b-2 border-graphite pb-1 font-display text-xl font-semibold uppercase md:text-2xl'
const fieldLabel = 'font-display text-base font-semibold text-graphite uppercase'

function Counter({ kind, value, detail, min, max, onChange }: { kind: QuickCountKind; value: number; detail?: string; min: number; max: number; onChange: (next: number) => void }) {
  const { label, noun } = COUNT_LABELS[kind]
  const step = 'grid size-11 place-items-center border-2 border-graphite bg-bone transition hover:bg-kraft active:scale-[0.96] disabled:pointer-events-none disabled:opacity-35'
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex flex-col">
        <span className={fieldLabel}>{label}</span>
        {detail && <span className="text-sm text-graphite-2">{detail}</span>}
      </span>
      <span className="flex items-center gap-4">
        <button type="button" aria-label={`Menos ${noun}`} disabled={value <= min} onClick={() => onChange(value - 1)} className={step}>
          <Minus weight="bold" className="size-4" />
        </button>
        <span className="numerals w-6 text-center text-lg" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label={`Más ${noun}`} disabled={value >= max} onClick={() => onChange(value + 1)} className={step}>
          <Plus weight="bold" className="size-4" />
        </button>
      </span>
    </div>
  )
}

export function AdjustBase({ base }: { base: Base }) {
  const { catalog } = useServices()
  const closeAdjust = useStore((s) => s.closeAdjust)
  const openSettings = useStore((s) => s.openSettings)
  const fromExample = useStore((s) => s.fromExample)
  const quick = moduleOf(base.plan).quick
  const baseMeasures = useMemo(() => dimensionsOf(base.plan, catalog), [base, catalog])

  const [typed, setTyped] = useState<Record<SpaceAxis, string>>({ width: '', depth: '', height: '' })
  const [counted, setCounted] = useState<FurniturePlan>(base.plan)
  const [finish, setFinish] = useState<FinishId>(base.finish ?? 'none')
  const [countMessage, setCountMessage] = useState<string | null>(null)
  const messageId = useId()
  const inputs = useRef<Partial<Record<SpaceAxis, HTMLInputElement | null>>>({})
  const fit = useMemo(() => fitToSpace(counted, spaceOf(typed), catalog), [counted, typed, catalog])
  const invalid = SPACE_AXES.find(([axis]) => isUnreadable(typed[axis]))
  const tooSmall = SPACE_AXES.find(([axis]) => fit.axes[axis].status === 'raised')
  const problem = invalid ?? tooSmall
  const summary = useMemo(() => summarizePlan(fit.plan, catalog, finish), [fit.plan, catalog, finish])
  const lines = summaryLines(summary)
  const stopper = blocking(fit)
  const shown = useMemo(() => {
    const { design } = exampleDesign({ ...base, plan: fit.plan, finish }, catalog)
    const geo = resolveGeometry(design, catalog)
    return { design, geo: geo.ok ? geo.value : null, error: geo.ok ? null : named(design, geo.errors[0]?.message) }
  }, [base, fit.plan, finish, catalog])

  const cabinet = fit.plan.kind === 'cabinet' ? (fit.plan as CabinetPlan) : null
  const counters = quick && cabinet ? quick.counts : []
  const limits = useMemo(() => (cabinet && counters.length ? countLimits(cabinet, catalog) : null), [cabinet, counters.length, catalog])
  const counts = cabinet ? quickCounts(cabinet) : null
  const asksSpace = quick?.measures === true

  const change = (kind: QuickCountKind, target: number) => {
    if (!cabinet) return
    const result = setCount(cabinet, kind, target, catalog)
    setCountMessage(result.ok ? null : result.message)
    setCounted(moduleOf(result.plan).withMeasures(result.plan, baseMeasures))
  }

  const notes = SPACE_AXES.flatMap(([axis, label]) => {
    const note = axisNote(fit.axes[axis])
    return note ? [`${label}: ${note}`] : []
  })
  const size = sizeLine(fit.measures)
  const openExample = (example: Parameters<typeof fromExample>[0]) => {
    const s = useStore.getState()
    if (lossOf(s)) s.openSpotlight(true, { name: example.name, code: base.code ?? null, example })
    else fromExample(example)
  }
  const open = () => {
    if (problem) {
      const input = inputs.current[problem[0]]
      input?.focus()
      input?.scrollIntoView({ block: 'center' })
      return
    }
    openExample(chosenExample(base, fit.plan, finish))
  }

  return (
    <div className="flex h-dvh flex-col bg-bone">
      <div className="hidden md:block">
        <AppHeader />
      </div>
      <header className="ink-band flex items-center justify-between px-3 py-1 md:hidden">
        <button type="button" onClick={closeAdjust} className="inline-flex min-h-11 items-center gap-2 px-2 font-display text-base font-semibold text-graphite uppercase">
          <ArrowLeft weight="bold" className="size-5" /> Catálogo
        </button>
        <Button variant="ghost" className="min-h-11 px-3" aria-label="Ajustes" onClick={() => openSettings(true)}>
          <GearSix className="size-5" />
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:grid md:grid-cols-[minmax(0,1fr)_420px]">
        <div className="relative h-[34dvh] shrink-0 bg-[var(--scene-bg)] md:h-auto md:min-h-0">
          {shown.geo ? (
            <div className="h-full" role="img" aria-label={`${base.name} en 3D: ${size.spoken}, ${shown.design.pieces.length} piezas.`}>
              <SceneBoundary>
                <Scene design={shown.design} geo={shown.geo} catalog={catalog} ghosts={NO_GHOSTS} marked={NO_GHOSTS} />
              </SceneBoundary>
            </div>
          ) : (
            <div className="drawing-sheet grid h-full place-items-center p-6 text-center text-sm">Este diseño tiene errores: {shown.error}</div>
          )}
        </div>
        <section aria-labelledby="adjust-title" className="flex min-h-0 flex-1 flex-col border-graphite md:border-l-[3px]">
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pt-6 pb-4 md:px-9 md:pt-5">
            <button type="button" onClick={closeAdjust} className="-ml-2 hidden min-h-11 w-fit items-center gap-2 px-2 font-display text-base font-semibold text-graphite uppercase hover:underline hover:decoration-2 hover:underline-offset-4 md:inline-flex">
              <ArrowLeft weight="bold" className="size-4" /> Ver bases
            </button>
            <div className="flex flex-col gap-1">
              <h1 id="adjust-title" className="font-display text-3xl leading-tight font-semibold uppercase md:text-4xl">
                {base.name}
              </h1>
              <p className="numerals text-base" aria-label={size.spoken}>
                {size.text}
              </p>
              <RoomLauncher
                source={baseSource(base, catalog, chosenExample(base, fit.plan, finish))}
                className="mt-2 min-h-11 w-fit disabled:opacity-50 border-2! border-graphite! font-display text-base! font-semibold text-graphite! uppercase"
                disabled={!shown.geo || !!problem || !!stopper}
                disabledReason={problem ? `Corregir ${problem[1].toLowerCase()}` : stopper ?? undefined}
              />
            </div>

            {asksSpace && (
              <section className="flex flex-col gap-3" aria-labelledby="where-title">
                <h2 id="where-title" className={heading}>
                  ¿Dónde lo vas a poner?
                </h2>
                <p className="text-base">Aproximado, en cm, está bien. Sin esto queda con las medidas de la base.</p>
                <div className="grid grid-cols-3 gap-3">
                  {SPACE_AXES.map(([axis, label]) => {
                    const hasError = isUnreadable(typed[axis]) || fit.axes[axis].status === 'raised'
                    return (
                      <label key={axis} className={`flex flex-col gap-1 ${fieldLabel}`}>
                        {label}
                        <span className={`flex min-h-12 items-center gap-1 border-2 bg-bone px-3 font-sans font-normal normal-case focus-within:outline-2 focus-within:outline-focus ${hasError ? 'border-graphite border-l-8' : 'border-graphite'}`}>
                          <input
                            inputMode="decimal"
                            value={typed[axis]}
                            placeholder={String(Math.round(baseMeasures[axis] / 10))}
                            ref={(el) => { inputs.current[axis] = el }}
                            aria-invalid={hasError}
                            aria-describedby={hasError ? messageId : undefined}
                            onChange={(e) => setTyped((t) => ({ ...t, [axis]: e.target.value }))}
                            className="numerals min-w-0 flex-1 bg-transparent text-lg text-graphite outline-none placeholder:text-graphite-2"
                          />
                          <span className="numerals text-xs text-graphite-2">cm</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
                <div id={messageId} aria-live="polite" className="flex flex-col gap-1 text-sm">
                  {invalid && <ErrorText>Escribe solo números, por ejemplo 90 o 37.5.</ErrorText>}
                  {notes.map((n) => (
                    <p key={n} className="text-graphite-2">
                      {n}
                    </p>
                  ))}
                  {!fit.fitsSpace && <ErrorText>Con esas medidas no cabe en tu espacio.</ErrorText>}
                </div>
              </section>
            )}

            {counts && limits && (
              <section className="flex flex-col gap-3" aria-labelledby="holds-title">
                <h2 id="holds-title" className={heading}>
                  ¿Qué lleva?
                </h2>
                {counters.map((kind) => (
                  <Counter key={kind} kind={kind} value={counts[kind]} detail={kind === 'door' ? doorsDetail(cabinet) : undefined} min={limits[kind].min} max={limits[kind].max} onChange={(next) => change(kind, next)} />
                ))}
                <p className="text-sm text-graphite-2" aria-live="polite">
                  {countMessage ?? 'Lo que se puede cambiar lo dice la ficha de este mueble.'}
                </p>
              </section>
            )}

            <section className="flex flex-col gap-3" aria-labelledby="how-title">
              <h2 id="how-title" className={heading}>
                ¿Cómo lo quieres?
              </h2>
              <FinishSelect value={finish} onChange={setFinish} />
            </section>

            {stopper && <ErrorText>{stopper}</ErrorText>}
            {fit.critical.length > 0 && !stopper && <p className="text-sm text-graphite-2">Con estas medidas la revisión marcaría: {fit.critical[0]}</p>}
          </div>

          <div className="flex shrink-0 flex-col gap-2 border-t-2 border-graphite px-5 pt-3 pb-3 md:gap-3 md:border-t-0 md:px-9 md:pb-6">
            {lines && (
              // The same ticket total as Materials: a heavy ruled box, its label in capitals, the figure in mono.
              <div className="flex items-baseline justify-between gap-3 md:items-center md:border-[3px] md:border-graphite md:px-5 md:py-4" aria-live="polite">
                <p className="flex flex-col text-base md:gap-1 md:text-lg">
                  <span className="hidden font-display text-lg leading-none font-semibold uppercase md:inline">Costo aproximado</span>
                  <span>
                    {lines.sheets}
                    <span className="text-graphite-2 md:hidden"> · aproximado</span>
                  </span>
                </p>
                <p className="numerals text-2xl font-semibold md:text-3xl">{lines.cost}</p>
              </div>
            )}
            {/* Opening the Studio is this screen's one action, so it carries the vermilion (UI-93). */}
            <Button variant="action" className="min-h-14 w-full text-lg" disabled={!problem && stopper !== null} onClick={open}>
              {problem ? `Corregir ${problem[1].toLowerCase()}` : 'Abrir en el Studio'} <ArrowRight weight="bold" />
            </Button>
            <Button variant="ghost" className="min-h-11 w-full text-base" onClick={() => openExample(base)}>
              Saltar y usar la base tal cual
            </Button>
          </div>
        </section>
      </div>
    </div>
  )
}
