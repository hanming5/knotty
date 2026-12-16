import { z } from 'zod'
import type { Design, Edge, Piece } from '../../design/schema'
import { choice, fromLabels, type FieldSpec } from './fields'
import type { Labels } from './module'

// Whether the edges that show are covered with edge banding or left with the plywood's layers in sight (triplay.md, «Cantos y cubrecanto»). Every module's plan takes it the same way.

export const EdgeBanding = z.enum(['banded', 'fronts', 'exposed'])
export type EdgeBanding = z.infer<typeof EdgeBanding>

/** What the expert reads on the field, the same in every module. */
export const EDGE_BANDING = 'banded (default); fronts: front edges and door outlines only; exposed: none'

export const EDGE_BANDING_LABELS = {
  banded: { option: 'Con cubrecanto', phrase: 'con cubrecanto', hint: 'Una tira de chapa tapa las capas del triplay en los cantos que se ven, y se barniza igual que la cara.' },
  fronts: {
    option: 'Solo los frentes',
    phrase: 'cubrecanto solo al frente',
    hint: 'El cubrecanto va solo en el canto de enfrente de cada tablero y alrededor de puertas y frentes de cajón. Los demás cantos que se ven (los lados y el fondo de una cubierta, el borde de arriba de los costados del cajón) quedan con las capas a la vista: se lijan y se sellan con el mismo acabado.',
  },
  exposed: {
    option: 'A la vista',
    phrase: 'cantos a la vista',
    hint: 'Sin cubrecanto: se ven las capas del triplay. Cada canto se lija (grano 120 y luego 180), se le mata la arista y se sella con el mismo acabado. En triplay de pino las capas salen disparejas y con huecos: conviene verlo antes de decidir.',
  },
} satisfies Labels<EdgeBanding>

type WithEdges = { edges?: EdgeBanding }

const isFront = (p: Piece) => p.role === 'door' || p.role === 'drawer-front'

/** The banded edges a piece keeps: none in sight; with fronts only, its front edge, or its whole outline when the piece is itself a front. */
const keptEdges = (p: Piece, edges: EdgeBanding | undefined): Edge[] => (edges === 'exposed' ? [] : edges === 'fronts' && !isFront(p) ? p.edges.filter((e) => e === 'front') : p.edges)

/** The plan's choice applied to the pieces it builds; a piece banded afterwards, on top of the plan, keeps its own. */
export const withEdges = (design: Design, edges: EdgeBanding | undefined): Design =>
  edges === 'exposed' || edges === 'fronts'
    ? {
        ...design,
        pieces: design.pieces.map((p) => {
          const kept = keptEdges(p, edges)
          return kept.length === p.edges.length ? p : { ...p, edges: kept }
        }),
      }
    : design

export const edgeBandingField = <P extends WithEdges>(): FieldSpec<P> =>
  choice<P, EdgeBanding>({ key: 'edges', label: 'Cantos', ...fromLabels(EDGE_BANDING_LABELS), get: (p) => p.edges ?? 'banded', set: (p, edges) => ({ ...p, edges }) })

export const describeEdgeBanding = (before: WithEdges, after: WithEdges): string[] => ((before.edges ?? 'banded') === (after.edges ?? 'banded') ? [] : [EDGE_BANDING_LABELS[after.edges ?? 'banded'].phrase])
