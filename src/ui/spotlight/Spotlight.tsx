import { Cube, Warning, XSquare } from '@phosphor-icons/react'
import * as Dialog from '@radix-ui/react-dialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Catalog } from '../../domain/materials/catalog'
import { analyze } from '../../domain/checks/analysis'
import { exampleDesign, type Example } from '../../domain/furniture/examples'
import type { ReferenceStore } from '../../ports/ReferenceStore'
import { cardsOf, type Card } from '../capture/cards'
import { STYLE_LABELS, found, notFoundNote, roomsLine } from '../capture/catalog'
import { Thumbnail } from '../capture/Thumbnail'
import { useServices } from '../services'
import { useStore } from '../store'
import { Button } from '../system/components'
import { Field, Input } from '../system/Field'
import { verdictsOf, type Verdict } from '../lab/verdicts'
import { linkedFicha } from './link'
import { fragmentOf } from '../navigation/routes'
import { keepLabel, lossNote, lossOf, swapLoss, type Asking, type SwapLoss } from './swap'
import { useLibraryCurrent } from '../library/places'
import { DownloadFirst } from '../files/DownloadFirst'
import { SaveFirst } from '../library/SaveFirst'
import { currentDesign } from '../../domain/session/state'

/** The thumbnails are built once: they only change with the app. */
let built: { references: ReferenceStore; catalog: Catalog; cards: Card[] } | null = null
function cardsOnce(references: ReferenceStore, catalog: Catalog): Card[] {
  if (built?.references !== references || built.catalog !== catalog) built = { references, catalog, cards: cardsOf(references.home(), catalog) }
  return built.cards
}

const LIST = 'spotlight-list'
const optionId = (id: string) => `spotlight-${id}`

function Mark({ verdict }: { verdict: Verdict }) {
  if (!verdict.valid) return <XSquare weight="fill" size={18} aria-label="Inválida" className="shrink-0 text-rust" />
  if (!verdict.notes.length) return null
  return (
    <span title={verdict.notes.join('\n')} className="flex shrink-0 items-center gap-1 text-xs text-graphite-2">
      <Warning size={16} /> {verdict.notes.length}
    </span>
  )
}

function Question({ name, again, loss, openName, onKeep, onLeave, onSwap }: { name: string; again: boolean; loss: SwapLoss; openName: string | null; onKeep: () => void; onLeave: () => void; onSwap: () => void }) {
  return (
    <>
      <Dialog.Title className="ink-band px-5 py-3 font-display text-2xl leading-tight font-semibold uppercase">{again ? `¿Empezar ${name} de nuevo?` : `¿Abrir ${name}?`}</Dialog.Title>
      <Dialog.Description className="px-5 text-base text-graphite">{lossNote(loss, openName)}</Dialog.Description>
      <div className="flex flex-wrap justify-end gap-2 border-t-2 border-graphite px-5 py-3">
        {/* A held Enter must not answer the question it just opened. */}
        <Button variant="secondary" autoFocus onKeyDown={(e) => e.repeat && e.preventDefault()} onClick={onKeep}>
          {keepLabel(loss, openName)}
        </Button>
        {loss === 'design' && <SaveFirst onLeave={onLeave} />}
        {loss === 'design' && <DownloadFirst />}
        <Button variant="danger" onClick={onSwap}>
          {again ? 'Empezar de nuevo' : `Abrir ${name}`}
        </Button>
      </div>
    </>
  )
}

function Finder({ onDone }: { onDone: () => void }) {
  const { references, catalog } = useServices()
  const debugVisible = useStore((s) => s.debugVisible)
  const phase = useStore((s) => s.phase)
  const state = useStore((s) => s.state)
  const swapTo = useStore((s) => s.swapTo)
  const startCapture = useStore((s) => s.startCapture)
  const ask = useStore((s) => s.spotlightAsk)
  const [text, setText] = useState('')
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const cards = cardsOnce(references, catalog)
  const [asking, setAsking] = useState<Asking | null>(ask)
  const verdicts = useMemo(() => (debugVisible ? verdictsOf(references.home(), catalog) : null), [debugVisible, references, catalog])
  const shown = cards.filter((c) => found(c.base, text))
  const current = shown[active]
  const libraryCurrent = useLibraryCurrent()
  const loss = swapLoss(phase, state, libraryCurrent.saved)
  const openCode = phase === 'studio' ? state?.ficha?.code : undefined

  useEffect(() => {
    if (current) document.getElementById(optionId(current.base.id))?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const swap = (example: Example) => {
    swapTo(example)
    onDone()
  }
  // Asked from outside the search (a ficha's «Abrir en el Studio», a link): keeping goes back there, not into the search.
  const keep = () => (ask ? onDone() : setAsking(null))
  const choose = ({ base }: Card) => {
    if (loss) setAsking({ name: base.name, code: base.code, example: base })
    else if (base.code === openCode) onDone()
    else swap(base)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (shown.length) setActive((i) => (i + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length)
    }
    if (e.key === 'Enter' && current && !e.repeat) {
      e.preventDefault()
      choose(current)
    }
  }

  const list = () => (
    <>
      <Dialog.Title className="sr-only">Buscar un mueble</Dialog.Title>
      <Field label="Buscar un mueble" hiddenLabel className="border-b-2 border-graphite p-3">
        <Input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded
          aria-controls={LIST}
          aria-activedescendant={current ? optionId(current.base.id) : undefined}
          autoComplete="off"
          autoFocus
          className="md:min-h-12 md:text-lg"
          placeholder="Nombre, cuarto, estilo o modelo"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
        />
      </Field>
      {shown.length ? (
        <ul id={LIST} role="listbox" aria-label="Muebles" className="min-h-0 flex-1 divide-y divide-graphite overflow-y-auto">
          {shown.map((card, i) => {
            const { base, size, boxes } = card
            const verdict = verdicts?.get(base.id)
            return (
              <li
                key={base.id}
                id={optionId(base.id)}
                role="option"
                aria-selected={i === active}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(card)}
                className={`flex cursor-pointer items-center gap-3 px-3 py-2 md:gap-4 ${i === active ? 'ink-band' : ''}`}
              >
                {/* The drawing keeps its paper on the ink row, or its lines would vanish. */}
                <span className="drawing-surface flex aspect-[4/3] w-24 shrink-0 items-center justify-center border-2 border-graphite bg-drawing-paper p-2 text-brand-ink md:w-32">
                  {boxes ? <Thumbnail boxes={boxes} /> : <Cube />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-display text-lg leading-tight font-semibold text-graphite uppercase">{base.name}</span>
                  <span className="truncate text-[15px] text-graphite-2">
                    <span className="font-mono text-sm">
                      {base.code}
                      {debugVisible && ` v${base.version}`}
                    </span>{' '}
                    · {STYLE_LABELS[base.style]} · {roomsLine(base)}
                  </span>
                  <span className="numerals truncate font-mono text-sm text-graphite-2" aria-label={size.spoken}>
                    {size.text}
                  </span>
                </span>
                {verdict && <Mark verdict={verdict} />}
                {base.code === openCode && <span className="shrink-0 border-2 border-graphite px-2 py-0.5 font-display text-sm font-semibold text-graphite uppercase">Abierto</span>}
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="flex flex-col items-start gap-3 p-5">
          <p className="text-base text-graphite-2" role="status">
            {notFoundNote(text)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setText('')
                input.current?.focus()
              }}
            >
              Borrar la búsqueda
            </Button>
            {phase === 'home' && (
              <Button
                variant="ghost"
                onClick={() => {
                  startCapture()
                  onDone()
                }}
              >
                Diseña el tuyo
              </Button>
            )}
          </div>
        </div>
      )}
      <p className="flex justify-between gap-3 border-t-2 border-graphite px-4 py-2 text-sm text-graphite-2">
        <span>Ancho × fondo × alto</span>
        <span className="hidden md:inline">↑ ↓ para moverte · Enter para abrir · Esc para cerrar</span>
      </p>
    </>
  )

  const question = asking && loss
  return (
    <Dialog.Content
      className={`animate-appear fixed inset-x-3 top-3 z-50 mx-auto flex max-h-[calc(100dvh-1.5rem)] max-w-2xl flex-col overflow-hidden border-2 border-graphite bg-bone sm:top-[12vh] sm:max-h-[76dvh] ${question ? 'gap-4' : ''}`}
      {...(question ? {} : { 'aria-describedby': undefined })}
      onEscapeKeyDown={(e) => {
        if (!asking || ask) return
        e.preventDefault()
        setAsking(null)
      }}
    >
      {question ? <Question name={asking.name} again={asking.code === openCode} loss={loss} openName={state ? currentDesign(state).name : null} onKeep={keep} onLeave={onDone} onSwap={() => swap(asking.example)} /> : list()}
    </Dialog.Content>
  )
}

/** The furniture finder over any screen: Ctrl+K or ⌘K opens it, and what is chosen takes the Studio. */
export function Spotlight() {
  const { references, catalog } = useServices()
  const open = useStore((s) => s.spotlightOpen)
  const setOpen = useStore((s) => s.openSpotlight)

  useEffect(() => {
    const linked = linkedFicha(location, references.home(), (example) => analyze(exampleDesign(example, catalog).design, catalog).valid)
    if (!linked) return
    const strip = (hash: string) => history.replaceState(null, '', `${location.pathname}${linked.search}${hash}`)
    strip(linked.hash)
    const { example } = linked
    if (!example) return
    const { swapTo } = useStore.getState()
    if (lossOf(useStore.getState())) return setOpen(true, { name: example.name, code: example.code ?? null, example })
    swapTo(example)
    // The address says where it landed: navigation that connects again (StrictMode does) must not read the home out of an empty fragment.
    strip(fragmentOf(useStore.getState()))
  }, [references, catalog, setOpen])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(!useStore.getState().spotlightOpen)
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [setOpen])

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-graphite/50" />
        <Finder onDone={() => setOpen(false)} />
      </Dialog.Portal>
    </Dialog.Root>
  )
}
