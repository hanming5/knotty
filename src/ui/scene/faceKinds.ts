import type { Axis, Edge, Piece } from '../../domain/design/schema'
import type { TextureKind } from './textures'

/** (u, v) axes of each BoxGeometry face, in the order of its materials: +x, −x, +y, −y, +z, −z. */
export const FACES: { normal: Axis; u: Axis; v: Axis; edge: Edge }[] = [
  { normal: 'x', u: 'z', v: 'y', edge: 'right' },
  { normal: 'x', u: 'z', v: 'y', edge: 'left' },
  { normal: 'y', u: 'x', v: 'z', edge: 'top' },
  { normal: 'y', u: 'x', v: 'z', edge: 'bottom' },
  { normal: 'z', u: 'x', v: 'y', edge: 'front' },
  { normal: 'z', u: 'x', v: 'y', edge: 'back' },
]

/** Grain on the big faces, plies on a bare edge; a banded edge shows its veneer strip, grain along the edge. */
export function faceKinds(piece: Pick<Piece, 'normal' | 'edges'>, grainAlong: Axis): { kind: TextureKind; banded: boolean }[] {
  return FACES.map((face) => {
    if (face.normal === piece.normal) return { kind: grainAlong === face.u ? 'grain-u' : 'grain-v', banded: false }
    if (piece.edges.includes(face.edge)) return { kind: piece.normal === face.u ? 'grain-v' : 'grain-u', banded: true }
    return { kind: piece.normal === face.u ? 'plies-u' : 'plies-v', banded: false }
  })
}
