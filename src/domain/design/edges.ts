import { CONTACT_TOLERANCE, overlap } from './boxes'
import type { Geometry } from './resolve'
import { isDrawerPart, type Axis, type Design, type Edge, type EdgeProfileChoice, type Piece } from './schema'
import { contactBetween } from './validation/contact'

// The four edges around a piece's face, and which of them rest against another piece: those cannot be seen, so they take no profile.

/** Where each edge is: the axis it faces along and whether it is the smaller (0) or larger (1) end. */
export const EDGE_SIDE: Record<Edge, { axis: Axis; end: 0 | 1 }> = {
  front: { axis: 'z', end: 1 },
  back: { axis: 'z', end: 0 },
  left: { axis: 'x', end: 0 },
  right: { axis: 'x', end: 1 },
  top: { axis: 'y', end: 1 },
  bottom: { axis: 'y', end: 0 },
}

/** The edges around the face of a piece with this thickness axis, in the order the sheet lists them. */
const FACE_EDGES: Record<Axis, Edge[]> = {
  y: ['front', 'left', 'right', 'back'],
  x: ['front', 'top', 'bottom', 'back'],
  z: ['top', 'left', 'right', 'bottom'],
}

/** Share of an edge's length the pieces against it must cover for it to count as hidden: a strip left over still shows. */
export const HIDDEN_COVERAGE = 0.95

const isFront = (p: Piece) => p.role === 'door' || p.role === 'drawer-front'

/** How much of [from, to] the spans cover together. */
function covered(spans: [number, number][], from: number, to: number): number {
  let total = 0
  let reach = from
  for (const [a, b] of spans.map(([a, b]): [number, number] => [Math.max(a, from), Math.min(b, to)]).sort((p, q) => p[0] - q[0])) {
    if (b <= reach) continue
    total += b - Math.max(a, reach)
    reach = b
  }
  return total
}

/** For each edge of the piece's face, the fixed piece covering nearly all of it, or null when it is seen; a front opens, so it hides only the drawer it moves with. */
export function edgeNeighbours(design: Design, geo: Geometry, pieceId: string): { edge: Edge; against: string | null }[] {
  const piece = design.pieces.find((p) => p.id === pieceId)
  const box = geo.boxes.get(pieceId)
  if (!piece || !box) return []
  const byId = new Map(design.pieces.map((p) => [p.id, p]))
  return FACE_EDGES[piece.normal].map((edge) => {
    const { axis, end } = EDGE_SIDE[edge]
    const face = box[`${axis}${end}`]
    const along = (['x', 'y', 'z'] as Axis[]).find((a) => a !== piece.normal && a !== axis)!
    const touching = [...geo.boxes].filter(([id, other]) => {
      if (id === pieceId) return false
      const neighbour = byId.get(id)
      if (neighbour && isFront(neighbour) && !isDrawerPart(piece)) return false
      const contact = contactBetween(pieceId, box, id, other)
      const facing = end ? other[`${axis}0`] : other[`${axis}1`]
      return contact?.axis === axis && Math.abs(facing - face) <= CONTACT_TOLERANCE
    })
    const from = box[`${along}0`]
    const to = box[`${along}1`]
    const hidden = covered(touching.map(([, o]) => [o[`${along}0`], o[`${along}1`]]), from, to) >= HIDDEN_COVERAGE * (to - from)
    const widest = touching.sort(([, a], [, b]) => overlap(b, box, along) - overlap(a, box, along))[0]
    return { edge, against: hidden ? widest[0] : null }
  })
}

/** The profiles of one piece, by edge. */
export const profilesOf = (design: Design, pieceId: string): EdgeProfileChoice[] => (design.edgeProfiles ?? []).filter((c) => c.piece === pieceId)

/** Each edge as the person names it. */
export const EDGE_LABEL: Record<Edge, string> = { front: 'Frente', back: 'Atrás', left: 'Izquierda', right: 'Derecha', top: 'Arriba', bottom: 'Abajo' }

/** The design with exactly these edges of the piece profiled; the other pieces keep theirs. */
export const withPieceProfiles = (design: Design, pieceId: string, choices: Omit<EdgeProfileChoice, 'piece'>[]): Design => ({
  ...design,
  edgeProfiles: [...(design.edgeProfiles ?? []).filter((c) => c.piece !== pieceId), ...choices.map((c) => ({ piece: pieceId, ...c }))],
})

/** How long an edge is: the side of the face it runs along. */
function edgeLength(geo: Geometry, pieceId: string, normal: Axis, edge: Edge) {
  const box = geo.boxes.get(pieceId)!
  const along = (['x', 'y', 'z'] as Axis[]).find((a) => a !== normal && a !== EDGE_SIDE[edge].axis)!
  return box[`${along}1`] - box[`${along}0`]
}

export interface ProfiledEdges {
  piece: string
  edges: Edge[]
  profile: EdgeProfileChoice['profile']
  /** Their length added up, in mm. */
  length: number
}

/** The profiled edges that are still free, by piece and profile, for the shopping and finishing list. */
export function profiledEdges(design: Design, geo: Geometry): ProfiledEdges[] {
  const lines: ProfiledEdges[] = []
  for (const p of design.pieces) {
    const free = new Set(edgeNeighbours(design, geo, p.id).filter((n) => !n.against).map((n) => n.edge))
    for (const c of profilesOf(design, p.id).filter((c) => free.has(c.edge))) {
      const line = lines.find((l) => l.piece === p.id && l.profile === c.profile)
      const length = edgeLength(geo, p.id, p.normal, c.edge)
      if (line) {
        line.edges.push(c.edge)
        line.length += length
      } else lines.push({ piece: p.id, edges: [c.edge], profile: c.profile, length })
    }
  }
  return lines
}
