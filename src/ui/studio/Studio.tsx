import * as Dialog from '@radix-ui/react-dialog'
import * as Tabs from '@radix-ui/react-tabs'
import { ArrowsOut, Bell, CaretDown, CaretUp, ChatCircleText, Check, ClockCounterClockwise, Cube, DoorOpen, Export, Eye, FloppyDisk, EyeSlash, GearSix, GridFour, LinkSimple, MagnifyingGlass, PencilSimple, Plus, Ruler, VideoCamera, Stack, Warning, X, type Icon, DotsThree } from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { currentDesign, type DesignState } from '../../domain/session/state'
import { exampleDesign } from '../../domain/furniture/examples'
import type { FurniturePlan } from '../../domain/furniture/modules/plan'
import { overallSize, type Design } from '../../domain/design/schema'
import { activeLabel } from '../../ports/Preferences'
import { Chat } from '../chat/Chat'
import { SceneBoundary } from '../scene/SceneBoundary'
import { Scene } from '../scene/Scene'
import { useServices } from '../services'
import { Button, IconButton } from '../system/components'
import { Emblem } from '../system/Brand'
import { HistoryButtons, HistoryKeys } from './HistoryKeys'
import { useExpertStatus, useLLMConfig } from '../shell/expertStatus'
import { draftOf, useStore, type EditSide, type SceneMode, type View } from '../store'
import type { CabinetPlan } from '../../domain/furniture/modules/cabinet'
import { partName, type Parts, type PartSpec } from '../../domain/furniture/modules/parts'
import { EditPanel } from './EditPanel'
import { StepStrip } from './StepStrip'
import { HistoryPanel } from './HistoryPanel'
import { ReviewActivity } from './ReviewActivity'
import { InvalidCanvas } from './InvalidCanvas'
import { PieceSheet } from './PieceSheet'
import { StatusChip } from './StatusChip'
import { useStatuses } from './statuses'
import { overlayAfter, useStudioView, type Overlay } from './view'
import { named } from '../../application/named'
import { currentPlan } from '../../application/useCases'
import { FichaOrigin } from './FichaOrigin'
import { measuresSummary } from '../../domain/furniture/modules/common'
import { moduleOf } from '../../domain/furniture/modules/plan'
import { NoticePanel } from './NoticePanel'
import { ExportFicha } from '../lab/ExportFicha'
import { Findings, findingsCount } from '../lab/Findings'
import { ModelSwitch } from '../lab/ModelSwitch'
import { fichaLink, optionsOf } from '../spotlight/link'
import { shortcutLabel } from '../spotlight/shortcut'
import { DownloadFirst } from '../files/DownloadFirst'
import { keepLabel, lossNote } from '../spotlight/swap'
import { SaveFirst } from '../library/SaveFirst'
import { RoomLauncher } from '../room/RoomLauncher'
import { withPageTransition } from '../system/pageTransition'
import { studioSource } from '../room/sources'

const VIEWS: { id: View; name: string }[] = [
  { id: 'front', name: 'Frente' },
  { id: 'side', name: 'Lado' },
  { id: 'three-quarter', name: '3/4' },
  { id: 'top', name: 'Arriba' },
]

const MODES: { id: SceneMode; name: string; Icon: Icon }[] = [
  { id: 'closed', name: 'Cerrado', Icon: Cube },
  { id: 'open', name: 'Abierto', Icon: DoorOpen },
  // Not «Armado»: that is the assembly step (how the furniture is put together).
  { id: 'exploded', name: 'Despiezado', Icon: ArrowsOut },
]

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const change = () => setMatches(m.matches)
    m.addEventListener('change', change)
    return () => m.removeEventListener('change', change)
  }, [query])
  return matches
}

// The stage's tools are ruled boxes in ink, like the panel's (UI-93).
const pill = 'pointer-events-auto flex items-center divide-x divide-graphite border-2 border-graphite bg-bone'
const segment = (active: boolean) => `grid min-h-11 min-w-11 place-items-center px-3 font-display text-base font-semibold uppercase transition ${active ? 'bg-graphite text-bone' : 'text-graphite hover:bg-kraft'}`

/** Looking at the furniture (UI-75): the camera in one native menu, and how the furniture shows as icons; the states give way while editing, which decides it. */
function LookBar() {
  const view = useStore((s) => s.view.name)
  const viewFrom = useStore((s) => s.viewFrom)
  const mode = useStore((s) => s.mode)
  const setMode = useStore((s) => s.setMode)
  const editing = useStore((s) => s.editing)
  return (
    <div className={pill}>
      <label className="relative flex min-h-11 items-center gap-1.5 px-1 @min-[390px]:px-3 font-display text-base font-semibold text-graphite uppercase hover:bg-kraft focus-within:outline-2 focus-within:outline-focus">
        <VideoCamera weight="bold" aria-hidden className="hidden @min-[390px]:block" />
        <select value={view} onChange={(e) => viewFrom(e.target.value as View)} aria-label="Vista de la cámara" className="appearance-none bg-transparent pr-3 uppercase outline-none @min-[390px]:pr-4">
          {VIEWS.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        <CaretDown className="pointer-events-none absolute right-1 @min-[390px]:right-2.5" aria-hidden />
      </label>
      {!editing && (
        <>
          <div className="flex items-center divide-x divide-graphite" role="group" aria-label="Cómo se ve el mueble">
            {MODES.map(({ id, name, Icon }) => (
              <button key={id} type="button" className={segment(mode === id)} onClick={() => setMode(id)} aria-pressed={mode === id} aria-label={name} title={name}>
                <Icon weight="bold" />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** Editing is a mode of its own (UI-74, UI-75), apart from looking. Only a plan with parts inside has an inside to edit. */
function EditBar({ inside }: { inside: boolean }) {
  const editing = useStore((s) => s.editing)
  const edit = useStore((s) => s.edit)
  const sides: { id: EditSide; name: string; Icon: Icon }[] = [{ id: 'outside', name: 'Exterior', Icon: PencilSimple }, ...(inside ? [{ id: 'inside' as const, name: 'Interior', Icon: GridFour }] : [])]
  return (
    <div className={pill} role="group" aria-label="Editar">
      {sides.map(({ id, name, Icon }) => (
        <button key={id} type="button" className={`${segment(editing === id)} gap-1.5 [grid-auto-flow:column]`} onClick={() => editing !== id && edit(id)} aria-pressed={editing === id} aria-label={`Editar: ${name}`} title={`Editar: ${name}`}>
          <Icon weight="bold" /> <span className="hidden @min-[560px]:inline">{name}</span>
        </button>
      ))}
    </div>
  )
}

/** The way from shaping the furniture to what it takes to build it (UI-90): the one filled action on the scene. */
function PrepareMaterials() {
  const openCheckout = useStore((s) => s.openCheckout)
  return (
    <button type="button" className="pointer-events-auto inline-flex min-h-12 items-center gap-2 bg-action px-2 font-display text-base @min-[360px]:px-4 @min-[360px]:text-lg leading-none font-semibold whitespace-nowrap text-on-action uppercase transition hover:brightness-110 active:scale-[0.97] @min-[560px]:px-6 @min-[560px]:text-xl" onClick={() => withPageTransition('forward', () => openCheckout(true))}>
      <Stack weight="bold" /> Preparar materiales
    </button>
  )
}

/** The measures on the furniture: a switch, so it sits apart from what is chosen. */
function DimensionsToggle() {
  const dimensions = useStore((s) => s.dimensions)
  const toggleDimensions = useStore((s) => s.toggleDimensions)
  return (
    <button
      type="button"
      onClick={toggleDimensions}
      aria-pressed={dimensions}
      aria-label="Cotas"
      title={dimensions ? 'Ocultar las cotas' : 'Mostrar las cotas'}
      className={`pointer-events-auto grid size-11 place-items-center border-2 border-graphite transition active:scale-[0.97] ${dimensions ? 'bg-graphite text-bone' : 'bg-bone text-graphite hover:bg-kraft'}`}
    >
      <Ruler weight="bold" />
    </button>
  )
}

const SCENE_TOOL = 'pointer-events-auto inline-flex h-11 items-center gap-2 border-2 border-graphite bg-bone px-4 font-display text-base font-semibold text-graphite uppercase transition hover:bg-kraft active:scale-[0.97]'
const SCENE_ROUND = 'pointer-events-auto grid size-11 place-items-center border-2 border-graphite bg-bone text-graphite transition hover:bg-kraft active:scale-[0.97] disabled:text-graphite-2/40'

/** Hiding the chosen piece, and the way back while any is hidden: over the measures switch, in sight whatever the panel shows. */
function PieceVisibility({ design, hidden }: { design: Design; hidden: number }) {
  const chosen = useStore((s) => s.selection ?? s.part?.piece ?? null)
  const hide = useStore((s) => s.hide)
  const showAll = useStore((s) => s.showAll)
  const piece = design.pieces.find((p) => p.id === chosen)
  return (
    <>
      {hidden > 0 && (
        <button type="button" onClick={showAll} className={SCENE_TOOL}>
          <Eye weight="bold" /> Mostrar todo <span className="numerals text-graphite-2">{hidden}</span>
        </button>
      )}
      {piece && (
        <button type="button" onClick={() => hide(piece.id)} aria-label={`Ocultar ${piece.name.toLowerCase()}`} className={SCENE_TOOL}>
          <EyeSlash weight="bold" /> Ocultar
        </button>
      )}
    </>
  )
}

function ConfirmNew({ children }: { children: ReactNode }) {
  const newDesign = useStore((s) => s.newDesign)
  const state = useStore((s) => s.state)
  const openName = state ? currentDesign(state).name : null
  const [open, setOpen] = useState(false)
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim fixed inset-0 z-40 bg-graphite/50" />
        <Dialog.Content className="sheet fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-sm flex-col gap-3 border-2 border-graphite bg-bone p-5 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2">
          <Dialog.Title className="font-display text-xl font-semibold">¿Empezar un diseño nuevo?</Dialog.Title>
          <Dialog.Description className="text-sm text-graphite">{lossNote('design', openName)}</Dialog.Description>
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="ghost">{keepLabel('design', openName)}</Button>
            </Dialog.Close>
            <SaveFirst onLeave={() => setOpen(false)} />
            <DownloadFirst />
            <Button variant="danger" onClick={newDesign}>
              Empezar de cero
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** The link to the ficha the design comes from, with the options of the whole piece (finish, assembly, board) as the design has them. */
function useFichaLink(state: DesignState): { copy: () => void; copied: boolean; label: string } | null {
  const { references, catalog } = useServices()
  const [copied, setCopied] = useState(false)
  const code = state.ficha?.code
  const base = code ? references.home().find((b) => b.code === code) : undefined
  const { plan } = currentPlan(state)
  if (!code || !base || !plan) return null
  const options = optionsOf(plan, currentDesign(state), exampleDesign(base, catalog) as { plan: FurniturePlan; design: Design })
  const said = Object.keys(options).length ? ', con su acabado, armado y material' : ''
  const copy = () =>
    void navigator.clipboard.writeText(fichaLink(code, options)).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  return { copy, copied, label: `Copiar el enlace a la ficha ${code}${said}` }
}

/** What is done with the open design now and then (UI-88): a sheet on a phone, a menu under its button on a wider screen. «Nuevo diseño» goes first, away from the thumb (UI-90). */
function MoreMenu({ state, expert, onExpert, debug }: { state: DesignState; expert: string; onExpert: (() => void) | null; debug: boolean }) {
  const link = useFichaLink(state)
  const { library } = useServices()
  const openLibrary = useStore((s) => s.openLibrary)
  const row = 'min-h-11 justify-start gap-3 px-3 text-[15px]'
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button variant="ghost" className="min-w-11 px-2" aria-label="Más opciones" title="Más opciones">
          <DotsThree weight="bold" />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim fixed inset-0 z-40 bg-graphite/50 sm:bg-transparent" />
        <Dialog.Content aria-describedby={undefined} className="sheet fixed inset-x-3 bottom-3 z-50 mx-auto flex max-h-[calc(100dvh-5rem)] max-w-sm flex-col gap-1 overflow-y-auto border-2 border-graphite bg-bone p-3 sm:inset-x-auto sm:top-16 sm:right-3 sm:bottom-auto sm:w-72 sm:p-2">
          <Dialog.Title className="sr-only">Más opciones</Dialog.Title>
          <ConfirmNew>
            <Button variant="ghost" className={row}>
              <Plus weight="bold" /> Nuevo diseño
            </Button>
          </ConfirmNew>
          <span className="mx-3 my-2 h-px bg-line" aria-hidden />
          {link && (
            <Button variant="ghost" className={row} onClick={link.copy}>
              {link.copied ? <Check weight="bold" /> : <LinkSimple />} {link.copied ? 'Enlace copiado' : 'Copiar el enlace a la ficha'}
            </Button>
          )}
          {library.available && (
            <Dialog.Close asChild>
              <Button variant="ghost" className={`${row} sm:hidden`} onClick={() => openLibrary(true)}>
                <FloppyDisk /> Mis muebles: guardar o abrir
              </Button>
            </Dialog.Close>
          )}
          <DownloadFirst menuRow={row} />
          {onExpert && (
            <Dialog.Close asChild>
              <Button variant="ghost" className={row} onClick={onExpert}>
                <GearSix /> El experto: {expert}
              </Button>
            </Dialog.Close>
          )}
          {debug && (
            <ExportFicha>
              <Button variant="ghost" className={row}>
                <Export /> Exportar la ficha para probe
              </Button>
            </ExportFicha>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// The band's actions read as the cut ticket's printed headings: condensed capitals, no box, ruled apart.
const BAND = 'font-display text-base uppercase disabled:bg-transparent'

/** `editing`: notices and history give way to the edit panel, so their buttons wait for it to end. `onLeave`: on a wide screen the way out of editing is the header's one vermilion action (UI-93). */
function Header({ state, shown, pending, overlay, editing, onOpen, onLeave }: { state: DesignState; shown: Design; pending: number; overlay: Overlay | null; editing: boolean; onOpen: (o: Overlay) => void; onLeave?: () => void }) {
  const debugVisible = useStore((s) => s.debugVisible)
  const openSettings = useStore((s) => s.openSettings)
  const openSpotlight = useStore((s) => s.openSpotlight)
  const openLibrary = useStore((s) => s.openLibrary)
  const goHome = useStore((s) => s.goHome)
  const { library } = useServices()
  const { plan, diverged } = currentPlan(state)
  const draft = useStore(draftOf)
  // The plan describes the current version, and a plan draft in view describes itself; an older one or a proposal only has its measures.
  const described = shown === currentDesign(state) ? (plan && !diverged ? plan : null) : draft?.design === shown ? draft.plan : null
  const summary = described ? moduleOf(described).summary(described, shown.dimensions) : measuresSummary(shown.dimensions)
  const active = activeLabel(useLLMConfig())
  const { available } = useExpertStatus()
  const openConnect = useStore((s) => s.openConnect)
  const label = available ? active : 'Sin experto'
  const toExpert = () => (available ? openSettings(true) : openConnect(true))
  // With a larger font the buttons go under the title rather than squeeze it: the title's least width is in rem, so it grows with the font.
  return (
    <header className="ink-band flex flex-wrap items-center gap-1 px-2 pt-2 sm:gap-3 sm:px-3 sm:pb-2 xl:px-5">
      <button type="button" className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2.5" onClick={goHome} aria-label="Inicio" title="Inicio: tu diseño se queda abierto">
        <Emblem className="size-7 sm:size-8" />
        <span aria-hidden className="hidden font-display text-[34px] leading-none font-semibold md:inline">Knotty</span>
      </button>
      <div className="min-w-32 flex-1 border-l-2 border-line pl-2 md:pl-3">
        <p className="font-display text-xl leading-tight font-semibold uppercase max-sm:line-clamp-2 sm:truncate md:text-[28px] xl:text-[38px] md:leading-none">{shown.name}</p>
        <p className="numerals text-xs text-graphite-2 text-pretty xl:truncate xl:text-sm">
          {summary}
          <FichaOrigin state={state} />
        </p>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-1 max-sm:w-full max-sm:justify-around max-sm:divide-x max-sm:divide-line max-sm:border-t max-sm:border-line sm:gap-3 md:gap-0 md:divide-x md:divide-line">
        {onLeave && (
          <button type="button" onClick={onLeave} title="Salir (Esc)" className="mr-2 inline-flex min-h-12 items-center bg-action px-6 font-display text-xl leading-none font-semibold text-on-action uppercase transition hover:brightness-110 active:scale-[0.97]">
            Terminar de editar
          </button>
        )}
        {library.available && (
          <Button variant="ghost" className={`px-4 max-sm:hidden ${BAND}`} onClick={() => openLibrary(true)} title="Mis muebles: guardar o abrir">
            <FloppyDisk /> Mis muebles
          </Button>
        )}
        <Button variant="ghost" className={`min-w-11 px-3 ${BAND}`} onClick={() => openSpotlight(true)} aria-label="Cambiar de mueble" title={`Cambiar de mueble (${shortcutLabel()})`}>
          <MagnifyingGlass />
        </Button>
        <Button variant="ghost" className={`min-w-11 gap-1 px-3 disabled:pointer-events-auto! ${BAND} ${overlay === 'history' ? 'bg-kraft' : ''}`} onClick={() => onOpen('history')} disabled={editing} aria-pressed={overlay === 'history'} aria-label={`Versión ${state.current}: ver el historial`} title={editing ? 'Termina de editar para ver el historial' : 'Historial'}>
          <ClockCounterClockwise /> <span className="numerals">v{state.current}</span>
        </Button>
        <Button variant="ghost" className={`relative min-w-11 px-3 disabled:pointer-events-auto! ${BAND} ${overlay === 'notices' ? 'bg-kraft' : ''}`} onClick={() => onOpen('notices')} disabled={editing} aria-pressed={overlay === 'notices'} aria-label={pending ? `${pending} ${pending === 1 ? 'aviso' : 'avisos'} por decidir` : 'Avisos'} title={editing ? 'Termina de editar para ver los avisos' : 'Avisos'}>
          <Bell weight={pending ? 'fill' : 'regular'} />
          {pending > 0 && <span className="numerals absolute -top-0.5 -right-0.5 grid min-w-5 place-items-center bg-graphite px-1 text-xs text-bone">{pending}</span>}
        </Button>
        {debugVisible && <ModelSwitch />}
        <MoreMenu state={state} expert={label} onExpert={debugVisible ? null : toExpert} debug={debugVisible} />
      </div>
    </header>
  )
}

/** On a phone the panel opens collapsed to its tabs so the furniture takes the screen; it rises to half or almost all of it. */
type Sheet = 'peek' | 'half' | 'full'
const SCENE_HEIGHT = { half: '50%', full: '30%' } as const

/** The panel slides to its new height instead of jumping there: only its transform moves, so the 3D canvas resizes once (#162). */
function useSheetSlide(sheet: Sheet) {
  const ref = useRef<HTMLElement>(null)
  const lastTop = useRef<number | null>(null)
  const lastSheet = useRef(sheet)
  useLayoutEffect(() => {
    const panel = ref.current
    if (!panel) return
    const from = lastTop.current
    const changed = lastSheet.current !== sheet
    lastSheet.current = sheet
    if (changed) panel.getAnimations().forEach((a) => a.cancel())
    const to = panel.getBoundingClientRect().top
    lastTop.current = to
    if (!changed || from === null || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const tokens = getComputedStyle(document.documentElement)
    panel.animate([{ transform: `translateY(${from - to}px)` }, { transform: 'none' }], { duration: parseFloat(tokens.getPropertyValue('--duration-base')), easing: tokens.getPropertyValue('--ease-drawer') })
  })
  return ref
}

export function Studio({ state }: { state: DesignState }) {
  const { catalog, references } = useServices()
  const view = useStudioView(state)
  const { current, currentAnalysis, shown, geo, board, selection } = view
  const backToVersion = useStore((s) => s.backToVersion)
  const selectPiece = useStore((s) => s.select)
  const previewFix = useStore((s) => s.previewFix)
  const debugVisible = useStore((s) => s.debugVisible)
  const editingSide = useStore((s) => s.editing)
  const chosenCell = useStore((s) => s.cell)
  const chosenPart = useStore((s) => s.part)
  const draft = useStore(draftOf)
  const desktop = useMedia('(min-width: 768px)')
  const wide = useMedia('(min-width: 1024px)')
  // The plan whose cells the interior view edits: the draft's, or the one applied; none on an old version or when the expert left the plan behind.
  const source = currentPlan(state)
  const editing = draft?.plan ?? source.plan
  // The plan edited from the furniture: by its parts, and a cabinet's cells from the interior view.
  const editable = !source.diverged && view.viewedVersion === null ? editing : null
  const parts = editable ? moduleOf(editable).parts : null
  const interiorPlan = editable?.kind === 'cabinet' ? (editable as CabinetPlan) : null
  const inside = editingSide === 'inside'
  const insideParts = !!parts?.list.some((p) => p.side === 'inside')
  const partOpen = editingSide && parts && chosenPart && !chosenCell ? chosenPart : null
  const partPieces = partOpen && parts ? shown.pieces.filter((p) => parts.ofPiece(p) === partOpen.id).map((p) => p.id) : []
  const partSpec = partOpen && parts && editable ? (parts.list as PartSpec<FurniturePlan>[]).find((p) => p.id === partOpen.id) : undefined
  // From outside on a wide screen the steps run across the top (UI-93); a phone keeps them as a list in the panel.
  const stripPlan = wide && editingSide === 'outside' ? editable : null
  const leave = useStore((s) => s.leave)
  // A request sent from the checkout lands here with the expert answering: the panel opens so the answer is in sight.
  const [sheet, setSheet] = useState<Sheet>(() => (useStore.getState().thinking ? 'half' : 'peek'))
  const tab = useStore((s) => s.studioTab)
  const setTab = useStore((s) => s.setStudioTab)
  const [dismissedResolved, setDismissedResolved] = useState<number | null>(null)
  // Notices, history and the selected piece take the place of the tabs, so the 3D stays in sight (D14).
  const overlay = useStore((s) => s.studioOverlay)
  const setOverlay = useStore((s) => s.setStudioOverlay)
  const showOverlay = (o: Overlay | null) => {
    if (o && view.showsPiece) selectPiece(null)
    setOverlay(o)
  }
  const toggleOverlay = (o: Overlay) => showOverlay(overlayAfter(overlay, o, view.showsPiece))
  const raise = () => setSheet((s) => (s === 'peek' ? 'half' : s))
  const toChat = () => {
    setOverlay(null)
    setTab('chat')
    raise()
  }
  // A piece, an edit, the notices or the history replace the tabs, so they never open collapsed.
  const shownSheet: Sheet = sheet === 'peek' && (editingSide || view.showsPiece || overlay) ? 'half' : sheet
  const collapsed = !desktop && shownSheet === 'peek' ? 'hidden' : ''
  const sheetRef = useSheetSlide(shownSheet)

  // A preview belongs to the version it was built on and to the open notices: a new version or closing them clears it.
  useEffect(() => previewFix(null), [state.current, overlay, previewFix])

  useEffect(() => {
    const onType = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useStore.getState().roomOpen) selectPiece(null)
    }
    window.addEventListener('keydown', onType)
    return () => window.removeEventListener('keydown', onType)
  }, [selectPiece])

  const statuses = useStatuses(state, view, {
    chatInSight: tab === 'chat' && !overlay,
    noticesOpen: overlay === 'notices',
    dismissedResolved,
    onDismissResolved: () => setDismissedResolved(state.current),
    onNotices: () => showOverlay('notices'),
    onProposal: toChat,
  })

  const scene = (
    <div className="relative h-full min-h-0 bg-[var(--scene-bg)] [container-type:size]">
      {geo ? (
        <div className={`h-full ${editingSide ? '[@container(height<340px)]:pt-[min(2.5rem,18cqh)]' : '[@container(height<550px)]:pt-4 [@container(height<550px)]:pb-[min(4rem,20cqh)]'}`} role="img" aria-label={`${shown.name} en 3D: ${overallSize(shown.dimensions)} (ancho, fondo, alto), ${shown.pieces.length} piezas. La lista completa está en Materiales.`}>
          <SceneBoundary>
            <Scene design={shown} geo={geo} catalog={catalog} ghosts={inside ? [] : view.changes.added} marked={inside && interiorPlan ? [] : partOpen ? partPieces : view.changes.changed} markedLabel={partSpec && editable ? partName(partSpec, editable) : null} problems={view.marked} cabinet={interiorPlan} parts={parts as Parts<never> | null} />
          </SceneBoundary>
        </div>
      ) : (
        <InvalidCanvas
          detail={named(shown, view.problems[0]?.message)}
          previous={view.previousVersion}
          onBack={() => view.previousVersion !== null && backToVersion(view.previousVersion)}
          onNotices={() => showOverlay('notices')}
        />
      )}
      <div className="pointer-events-none absolute inset-x-1 top-3 z-10 flex flex-wrap items-start justify-between gap-1 @min-[360px]:inset-x-3 @min-[360px]:gap-2 @min-[560px]:inset-x-4 @min-[560px]:top-4">
        <div className="flex flex-col items-start gap-2">
          {geo && <LookBar />}
          {!editingSide && <StatusChip statuses={statuses} />}
        </div>
        {geo && <EditBar inside={insideParts} />}
      </div>
      {!editingSide && geo && (
        <div className="pointer-events-none absolute inset-x-16 bottom-3 z-10 flex justify-center md:bottom-4">
          <PrepareMaterials />
        </div>
      )}
      {geo && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-col items-start gap-2 md:bottom-4 md:left-4">
          <HistoryButtons />
        </div>
      )}
      {geo && (
        <div className="pointer-events-none absolute right-3 bottom-3 z-10 flex flex-col items-end gap-2 md:right-4 md:bottom-4">
          <PieceVisibility design={shown} hidden={view.hidden.length} />
          {!editingSide && <RoomLauncher round source={studioSource(state, references.home())} className={SCENE_ROUND} disabled={shown !== currentDesign(state)} />}
          <DimensionsToggle />
        </div>
      )}
    </div>
  )

  const overlayPanel = overlay && (
    <section className="flex h-full min-h-0 animate-fade-in flex-col bg-bone/60" aria-label={overlay === 'notices' ? 'Avisos' : 'Historial'}>
      <div className="flex min-h-11 items-center gap-2 border-b-2 border-graphite px-4">
        {overlay === 'notices' ? <Bell className="text-graphite" weight="bold" /> : <ClockCounterClockwise className="text-graphite" weight="bold" />}
        <h2 className="flex-1 font-display text-base font-semibold uppercase">{overlay === 'notices' ? `Avisos${board.pending.length ? ` · ${board.pending.length} por decidir` : ''}` : 'Historial'}</h2>
        <IconButton onClick={() => setOverlay(null)} aria-label="Cerrar">
          <X />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{overlay === 'notices' ? <NoticePanel key={state.current} state={state} board={board} onAnswer={toChat} /> : <HistoryPanel state={state} />}</div>
    </section>
  )

  const panel = (
    <>
      {editingSide && (
        <EditPanel
          state={state}
          side={editingSide}
          plan={editable}
          applied={editable ? source.plan : null}
          geo={currentAnalysis.geo ?? null}
          pieceSheet={view.showsPiece && geo ? <PieceSheet key={selection} design={shown} geo={geo} catalog={catalog} editable={view.editable} closable={false} /> : null}
          exitInPanel={!wide}
          strip={!!stripPlan}
        />
      )}
      {!editingSide && view.showsPiece && geo && <PieceSheet key={selection} design={shown} geo={geo} catalog={catalog} editable={view.editable} />}
      <div className={`h-full min-h-0 ${editingSide || view.showsPiece ? 'hidden' : ''}`}>
        {overlayPanel}
        <Tabs.Root value={tab} onValueChange={setTab} className={`h-full min-h-0 flex-col bg-bone/60 ${overlay ? 'hidden' : 'flex'}`}>
          <Tabs.List className={`flex items-center gap-0.5 overflow-x-auto border-b-2 border-graphite px-2 [scrollbar-width:none] `} aria-label="Panel">
            {[
              { id: 'chat', name: 'Conversación', icon: <ChatCircleText /> },
              ...(debugVisible ? [{ id: 'findings', name: 'Hallazgos', icon: <Warning /> }] : []),
            ].map((t) => (
              <Tabs.Trigger
                key={t.id}
                value={t.id}
                onClick={raise}
                className="relative flex min-h-11 items-center gap-1.5 px-2.5 font-display text-base font-semibold text-graphite-2 uppercase transition data-[state=active]:text-graphite data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:-bottom-0.5 data-[state=active]:after:h-1 data-[state=active]:after:bg-graphite"
              >
                <span className="hidden sm:inline-flex">{t.icon}</span>
                {t.name}
                {t.id === 'findings' && findingsCount(currentAnalysis) > 0 && <span className="numerals font-mono text-xs text-graphite-2">{findingsCount(currentAnalysis)}</span>}
                {t.id === 'chat' && state.tray.length > 0 && <span className="numerals grid size-5 place-items-center bg-graphite text-xs text-bone" title="En la bandeja">{state.tray.length}</span>}
              </Tabs.Trigger>
            ))}
            {!desktop && (
              <div className="ml-auto flex">
                {shownSheet !== 'peek' && (
                  <IconButton onClick={() => setSheet(shownSheet === 'full' ? 'half' : 'peek')} aria-label="Bajar el panel">
                    <CaretDown />
                  </IconButton>
                )}
                {shownSheet !== 'full' && (
                  <IconButton onClick={() => setSheet(shownSheet === 'peek' ? 'half' : 'full')} aria-label="Subir el panel">
                    <CaretUp />
                  </IconButton>
                )}
              </div>
            )}
          </Tabs.List>
          <Tabs.Content value="chat" className={`min-h-0 flex-1 ${collapsed}`}>
            <Chat state={state} />
          </Tabs.Content>
          {debugVisible && (
            <Tabs.Content value="findings" className={`min-h-0 flex-1 overflow-y-auto ${collapsed}`}>
              <Findings design={current} analysis={currentAnalysis} />
            </Tabs.Content>
          )}
        </Tabs.Root>
      </div>
    </>
  )

  return (
    <div className="flex h-dvh flex-col">
      <HistoryKeys />
      <Header state={state} shown={shown} pending={board.pending.length} overlay={editingSide ? null : overlay} editing={!!editingSide} onOpen={toggleOverlay} onLeave={wide && editingSide ? () => leave() : undefined} />
      <ReviewActivity compact />
      {/* Keep the canvas and its interior controls mounted across the sheet breakpoint. */}
      <div className={desktop
        ? `grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(360px,40%)] lg:grid-cols-[minmax(0,1fr)_440px] ${stripPlan ? 'grid-rows-[auto_minmax(0,1fr)] border-x-4 border-b-4 border-graphite' : ''}`
        : 'flex min-h-0 flex-1 flex-col overflow-hidden'}>
        {stripPlan && (
          <div className="col-span-2">
            <StepStrip state={state} plan={stripPlan} />
          </div>
        )}
        <div
          className={desktop || shownSheet !== 'peek' ? `min-h-0 ${!desktop && inside && draft ? '[@media(max-height:700px)]:max-h-[35%]' : ''}` : 'min-h-0 flex-1'}
          style={desktop || shownSheet === 'peek' ? undefined : { height: SCENE_HEIGHT[shownSheet] }}
        >
          {scene}
        </div>
        <aside
          ref={desktop ? undefined : sheetRef}
          className={desktop
            ? `relative min-h-0 ${stripPlan ? 'border-l-4 border-graphite' : 'border-l-2 border-graphite'}`
            : `relative z-10 border-t border-line bg-bone ${shownSheet === 'peek' ? 'shrink-0' : 'min-h-0 flex-1'}`}
        >
          {panel}
        </aside>
      </div>
    </div>
  )
}
