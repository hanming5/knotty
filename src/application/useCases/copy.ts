import { overallSize, type Design, type Dimensions } from '../../domain/design/schema'
import { KIND_NOUN, type DesignKind } from '../../domain/design/kind'
import { viewLabel } from '../../domain/furniture/reading/reading'
import type { SpaceOverflow } from '../../domain/furniture/quick'
import type { Repair } from '../../domain/editing/repair/repair'
import type { Photo } from '../../ports/LLMProvider'
import { WHERE_TO_EDIT } from '../../domain/furniture/modules/common'

// What Knotty says in the chat, in its own voice, around what the expert answers.

export const EXPERT_FAILED = 'Algo falló al consultar al experto.'
export const CANCELLED = 'Cancelado.'

/** What the person asked for at the start, as the first chat message. */
export function initialRequest(input: { measures: Dimensions | null; photos: Photo[]; notes: string }) {
  const measures = input.measures ? `Mide ${overallSize(input.measures)} (ancho, fondo, alto).` : 'No sé las medidas.'
  const name = (f: Photo, i: number) => (f.view ? viewLabel(f.view).toLowerCase() : String(i + 1))
  const views = input.photos.flatMap((f) => (f.view ? [viewLabel(f.view).toLowerCase()] : []))
  const photos = input.photos.length ? `Te mando ${input.photos.length === 1 ? 'una foto' : `${input.photos.length} fotos`}${views.length ? ` (${views.join(', ')})` : ''}.` : ''
  const photoNotes = input.photos.flatMap((f, i) => (f.note?.trim() ? [`Sobre la foto ${name(f, i)}: ${f.note.trim()}`] : []))
  return [input.notes.trim(), photos, ...photoNotes, measures].filter(Boolean).join('\n\n')
}

export const estimatedMeasures = (dimensions: Dimensions) =>
  `Como no tenías las medidas, las estimé: ${overallSize(dimensions)} (ancho, fondo, alto). Dime las reales cuando las tengas y lo ajusto.`

const SPACE_SIDE = { width: 'ancho', height: 'alto', depth: 'fondo' } as const

export const doesNotFitSpace = (over: SpaceOverflow[]) =>
  `Ojo: no cabe en tu espacio. ${over.map((o) => `${SPACE_SIDE[o.axis]} ${o.size} mm (tienes ${o.room})`).join(', ')}. Dime si lo achico o si el espacio es otro.`

export const repairedOnMyOwn = (repairs: Repair[]) => `Ajusté por mi cuenta ${repairs.length === 1 ? 'un detalle' : `${repairs.length} detalles`}: ${repairs.map((x) => x.message).join(' ')}`

export const leftUnresolved = (problems: string) =>
  `No logré que todo cerrara: quedaron ${problems}. Te las marqué en el 3D y en los avisos; pídeme que las corrija y lo arreglo sin empezar de cero.`

export const reconstructFailed = (withPhotos: boolean, problems: string, attempts: number) =>
  `${withPhotos ? 'No logré armar un modelo con estas fotos' : 'No logré armar un modelo con esa descripción'}${problems ? `: en ${attempts} intentos quedaron ${problems}` : ''}. ${withPhotos ? 'Prueba con otra toma de frente y una de 3/4 con buena luz.' : 'Prueba contando qué es, sus partes principales (repisas, puertas, cajones) y para qué lo vas a usar.'}`

export const alsoRepaired = (repairs: Repair[]) => `Además ajusté por mi cuenta: ${repairs.map((x) => x.message).join(' ')}`

export const stillPending = (problems: string) => `Todavía quedan ${problems}; pídeme que las corrija.`

export function adjustFailed(lastError: string) {
  const reason = lastError.trim().replace(/\.?$/, '.')
  return `No logré hacer ese cambio sin romper el diseño, así que no apliqué nada. ${reason.charAt(0).toUpperCase()}${reason.slice(1)} ¿Lo intentamos de otra forma?`
}

/** Why a valid change still waits for the person. */
export const holdText = {
  removesStructure: (names: string[]) => `Quiere quitar ${names.join(', ')}, que sostienen el mueble y no pediste quitar.`,
  askedQuestions: 'Hizo preguntas: el cambio espera tus respuestas.',
  changesRequirements: (texts: string[]) => `Cambia o quita algo que tú dijiste: ${texts.map((t) => `«${t}»`).join(', ')}. Aplícalo solo si ya no es cierto.`,
}

/** Closes an answer that tried to change what the person said: an answer makes no proposal to hold. */
export const requirementsKept = (texts: string[]) => `No cambié ${texts.map((t) => `«${t}»`).join(', ')}: es algo que tú dijiste. Si ya no aplica, quítalo en la pestaña Mueble.`

/** What Knotty says when it changed the plan by itself, without the expert. */
export const localText = {
  applied: (changes: string[]) => `Listo, lo cambié en la ficha: ${changes.join(', ')}.`,
  already: 'Ya está así en la ficha; no cambié nada.',
  unclear: 'Eso lo puedo leer de dos formas. ¿Cuál es?',
  howMuch: '¿Cuánto? Elige uno, o pídelo con la medida.',
  notRead: (offered: boolean) =>
    `Eso no lo sé hacer sola. Entiendo medidas, cantidades y opciones de la ficha${offered ? ', como estas' : ''}; para lo demás, conecta a tu experto.`,
  pending: (changes: string[], criticals: string[], holds: boolean) =>
    `Preparé el cambio en la ficha (${changes.join(', ')}), pero ${holds ? 'quita piezas que sostienen el mueble' : criticals.length === 1 ? `deja un punto crítico: ${criticals[0]}` : `deja ${criticals.length} puntos críticos`}. Queda como propuesta para que lo decidas.`,
}

/** What the expert reads to redo a design as another kind: the first request, and the old measures only as a reference. */
export function redoRequest(first: string, before: Design, kind: DesignKind) {
  const { height, width, depth } = before.dimensions
  const was = before.kind ? `${KIND_NOUN[before.kind]} (${before.kind})` : `«${before.name}»`
  return `${first}\n\nThis was designed as ${was}, ${height} × ${width} × ${depth} mm (height, width, depth). The person now wants ${KIND_NOUN[kind]} (${kind}): design that instead, and take the old measures only as a reference, not as the new ones.`
}

export const redone = (noun: string) => `Lo rehice como ${noun}. Lo anterior sigue en el historial.`

export const partsStillOff = (difference: string) => `Ojo: ${difference.replace(/^Se/, 'se')} Si no es lo que querías, cámbialo ${WHERE_TO_EDIT}.`
