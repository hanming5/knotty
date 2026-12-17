import type { Example } from '../../domain/furniture/examples'
import type { DesignState } from '../../domain/session/state'
import type { Phase, Store } from '../store'

/** A piece of furniture the spotlight asks about before opening it. */
export interface Asking {
  name: string
  code: string | null
  example: Example
  /** Set when what opens is the person's version kept in this place of «Mis muebles», not the ficha. */
  place?: number
}

/** What swapping the furniture throws away, so the spotlight asks first; null when nothing of the person's is lost. */
export type SwapLoss = 'design' | 'capture' | 'analyzing'

const asOpened = (state: DesignState) =>
  !!state.ficha && state.versions.length === 1 && state.chat.every((m) => m.author === 'expert') && !state.tray.length && !state.requirements.length && !state.accepted.length && !Object.keys(state.locks).length && !state.review

/** `saved`: the open design sits in one of the person's places as it is now, so nothing of it goes away. */
export function swapLoss(phase: Phase, state: DesignState | null, saved = false): SwapLoss | null {
  if (phase === 'analyzing') return 'analyzing'
  if (phase === 'capture') return 'capture'
  if (!state) return null
  return saved || asOpened(state) ? null : 'design'
}

/** The place whose saved design is open in the Studio, so choosing it again only closes the search; null on any other screen, where it still has to be opened. */
export const openSavedPlace = (phase: Phase, current: { place: number | null; saved: boolean }) => (phase === 'studio' && current.saved ? current.place : null)

export const lossOf = (s: Pick<Store, 'phase' | 'state' | 'services'>) => swapLoss(s.phase, s.state, s.services?.library.current().saved)

export const LOSS_NOTE: Record<SwapLoss, string> = {
  design: 'Se borran este diseño, su historial y la conversación. Guárdalo en «Mis muebles» o descárgalo antes de continuar. El archivo incluye la conversación y las miniaturas de tus fotos.',
  capture: 'Se pierde lo que llevas escrito y las fotos que subiste.',
  analyzing: 'El experto está diseñando tu mueble: se cancela y se pierde.',
}

/** The loss note, saying first which design is open when that design is what would be lost. */
export const lossNote = (loss: SwapLoss, openName: string | null) => (loss === 'design' && openName ? `Estás trabajando en «${openName}». ${LOSS_NOTE.design}` : LOSS_NOTE[loss])

/** The button that keeps the open design names it, so the person knows what they keep. */
export const keepLabel = (loss: SwapLoss, openName: string | null) => (loss === 'design' && openName ? `Seguir con ${openName}` : 'Conservar')
