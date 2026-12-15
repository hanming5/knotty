import { describe, expect, it } from 'vitest'
import { FACES, faceKinds } from './faceKinds'

const byEdge = (kinds: ReturnType<typeof faceKinds>) => Object.fromEntries(FACES.map((f, i) => [f.edge, kinds[i]]))

describe('what each face of a piece shows', () => {
  it('a shelf with its front banded: veneer along the front, plies on the bare edges', () => {
    const faces = byEdge(faceKinds({ normal: 'y', edges: ['front'] }, 'x'))
    expect(faces.front).toEqual({ kind: 'grain-u', banded: true })
    expect(faces.back).toEqual({ kind: 'plies-v', banded: false })
    expect(faces.left).toEqual({ kind: 'plies-v', banded: false })
    expect(faces.top).toEqual({ kind: 'grain-u', banded: false })
  })

  it('a side with no banding shows plies on all four edges', () => {
    const faces = faceKinds({ normal: 'x', edges: [] }, 'y')
    expect(faces.filter((f) => f.kind.startsWith('plies'))).toHaveLength(4)
  })

  it('a banded edge runs its grain along the edge, whatever the face grain', () => {
    // A side standing up (normal x): its banded front edge is tall, so its grain runs up (v).
    expect(byEdge(faceKinds({ normal: 'x', edges: ['front'] }, 'y')).front).toEqual({ kind: 'grain-v', banded: true })
    // Its top edge runs front to back (z, the top face's v).
    expect(byEdge(faceKinds({ normal: 'x', edges: ['top'] }, 'y')).top).toEqual({ kind: 'grain-v', banded: true })
  })
})
