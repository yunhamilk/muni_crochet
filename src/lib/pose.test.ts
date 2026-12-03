import { describe, expect, it } from 'vitest'
import { applyAffine, assemble, NO_EDIT, poseAll, rotation, stretch, stretchMesh, type Frame, type PieceEdit } from './pose'

const edit = (e: Partial<PieceEdit>): PieceEdit => ({ ...NO_EDIT, ...e })
const close = (a: number[], b: number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 6))

describe('one piece', () => {
  const frame: Frame = { pivot: [1, 2, 3], axis: [1, 0, 0] }

  it('no edit leaves every point where it was', () => {
    const [f] = poseAll([frame], [-1], [NO_EDIT])
    close(applyAffine(f, 5, 6, 7), [5, 6, 7])
  })

  it('"length" stretches along the axis only, from the pivot', () => {
    const [f] = poseAll([frame], [-1], [edit({ length: 2 })])
    close(applyAffine(f, 2, 2, 3), [3, 2, 3]) // 1 along the axis → 2
    close(applyAffine(f, 1, 5, 3), [1, 5, 3]) // across the axis: unchanged
  })

  it('"width" stretches across the axis only', () => {
    const [f] = poseAll([frame], [-1], [edit({ width: 3 })])
    close(applyAffine(f, 2, 3, 3), [2, 5, 3])
  })

  it('turns around the pivot', () => {
    const [f] = poseAll([frame], [-1], [edit({ turn: [0, 0, 90] })])
    close(applyAffine(f, 2, 2, 3), [1, 3, 3]) // +x turned a quarter around z → +y
  })

  it('moves', () => {
    const [f] = poseAll([frame], [-1], [edit({ move: [0, -1, 0.5] })])
    close(applyAffine(f, 0, 0, 0), [0, -1, 0.5])
  })

  it('stretch with a tilted axis keeps the axis direction', () => {
    const a = Math.SQRT1_2
    const S = stretch([a, a, 0], edit({ length: 2 }))
    close([S[0] * a + S[1] * a, S[3] * a + S[4] * a], [2 * a, 2 * a])
  })

  it('rotation keeps lengths', () => {
    const R = rotation([30, 45, 60])
    const v = [R[0] + R[1] * 2 + R[2] * 3, R[3] + R[4] * 2 + R[5] * 3, R[6] + R[7] * 2 + R[8] * 3]
    expect(Math.hypot(...v)).toBeCloseTo(Math.hypot(1, 2, 3), 9)
  })
})

describe('pieces sewn onto pieces', () => {
  // A body with its middle at the origin, and an ear sewn on at (0, 1, 0) pointing up.
  const frames: Frame[] = [
    { pivot: [0, 0, 0], axis: [0, 1, 0] },
    { pivot: [0, 1, 0], axis: [0, 1, 0] },
  ]
  const parents = [-1, 0]

  it('the ear turns with the body', () => {
    const [, ear] = poseAll(frames, parents, [edit({ turn: [0, 0, 90] }), NO_EDIT])
    close(applyAffine(ear, 0, 2, 0), [-2, 0, 0])
  })

  it('the ear rides out on a bigger body but stays its own size', () => {
    const [, ear] = poseAll(frames, parents, [edit({ size: 2 }), NO_EDIT])
    close(applyAffine(ear, 0, 1, 0), [0, 2, 0]) // where it's sewn on moved out
    close(applyAffine(ear, 0, 1.5, 0), [0, 2.5, 0]) // still half a unit tall
  })

  it("the ear's own edit happens around where it's sewn on", () => {
    const [body, ear] = poseAll(frames, parents, [NO_EDIT, edit({ length: 3 })])
    close(applyAffine(body, 0, 0.5, 0), [0, 0.5, 0])
    close(applyAffine(ear, 0, 1.5, 0), [0, 2.5, 0])
  })
})

it('stretchMesh only stretches (it ignores turns and moves)', () => {
  const mesh = { positions: [0, 0, 0, 0, 1, 0], index: [] }
  const frame: Frame = { pivot: [0, 0, 0], axis: [0, 1, 0] }
  const out = stretchMesh(mesh, frame, edit({ length: 2, turn: [0, 0, 90], move: [5, 5, 5] }))
  close(Array.from(out.positions), [0, 0, 0, 0, 2, 0])
})

it('assemble joins the pieces and remembers where each triangle came from', () => {
  const tri = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], index: [0, 1, 2] }
  const a = assemble([{ mesh: tri, faces: [7] }, { mesh: tri, faces: [] }], poseAll(
    [{ pivot: [0, 0, 0], axis: [0, 1, 0] }, { pivot: [0, 0, 0], axis: [0, 1, 0] }], [-1, -1], [NO_EDIT, edit({ move: [5, 0, 0] })]))
  expect(Array.from(a.mesh.index!)).toEqual([0, 1, 2, 3, 4, 5])
  expect(Array.from(a.facePiece)).toEqual([0, 1])
  expect(Array.from(a.faceSource)).toEqual([7, -1])
  expect(a.mesh.positions[9]).toBe(5)
})
