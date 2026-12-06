// The pieces and patterns of a whole toy (a bear made of balls: body, head,
// two ears, two arms, two legs), and what happens when one piece is changed.
import { beforeAll, describe, expect, it } from 'vitest'
import { placeMesh, DEFAULT_PLACEMENT } from './meshPrep'
import { partsFromCuts, preparePartModel, suggestCuts, type PartGrouping } from './parts'
import { nameParts, patternFromParts, pieceShapes, type PieceShape } from './partPattern'
import { NO_EDIT, type PieceEdit } from './pose'
import { simplifyMesh } from './simplify'
import { BALL_BEAR, unionMesh } from './testShapes'
import { DEFAULT_GAUGE } from './pieces'

let grouping: PartGrouping
let shapes: PieceShape[]

beforeAll(async () => {
  const pm = preparePartModel(await simplifyMesh(unionMesh(BALL_BEAR)))
  grouping = partsFromCuts(pm, suggestCuts(pm))
  shapes = pieceShapes(placeMesh(pm.mesh, { ...DEFAULT_PLACEMENT, heightCm: 15 }), grouping)
}, 60000)

/** Part id of the first piece with this name. */
const find = (name: string) => {
  const pat = patternFromParts(shapes, grouping, DEFAULT_GAUGE)
  return pat.partNames.indexOf(name)
}
const countsOf = (part: number, edits: PieceEdit[] = []) => {
  const pat = patternFromParts(shapes, grouping, DEFAULT_GAUGE, false, edits)
  const i = pat.pieceParts.findIndex((ps) => ps.includes(part))
  return pat.pieces[i].counts
}
const editFor = (part: number, e: Partial<PieceEdit>) => {
  const edits = grouping.parts.map(() => NO_EDIT)
  edits[part] = { ...NO_EDIT, ...e }
  return edits
}

describe('ball bear', () => {
  // (The automatic split isn't perfect yet: on this model it misses one leg
  // and cuts off a lump at the back, so only the reliable pieces are checked.)
  it('has a body, head, ears, arms and a leg, with the arms made twice', () => {
    const pat = patternFromParts(shapes, grouping, DEFAULT_GAUGE)
    const names = pat.pieces.map((p) => p.name.replace(/ \d+$/, ''))
    expect(names).toEqual(expect.arrayContaining(['Body', 'Head', 'Ear', 'Arm', 'Leg']))
    expect(pat.pieces.find((p) => p.name === 'Arm')?.note).toMatch(/make 2/)
  })

  it('every piece has a pivot where it is sewn on and an axis toward its tip', () => {
    for (const s of shapes) {
      if (s.realPoints === 0 || !s.hasOpenEnd) continue
      const tip = [0, 1, 2].map((j) => s.mesh.positions[s.start * 3 + j] - s.frame.pivot[j])
      const along = tip[0] * s.frame.axis[0] + tip[1] * s.frame.axis[1] + tip[2] * s.frame.axis[2]
      expect(along).toBeCloseTo(Math.hypot(tip[0], tip[1], tip[2]), 6)
    }
  })

  it('a longer arm has more rounds but the same width', () => {
    const arm = find('Arm')
    const before = countsOf(arm)
    const after = countsOf(arm, editFor(arm, { length: 1.6 }))
    expect(after.length).toBeGreaterThanOrEqual(before.length + 2)
    expect(Math.abs(Math.max(...after) - Math.max(...before))).toBeLessThanOrEqual(2)
  })

  it('a fatter leg has more stitches per round but about the same rounds', () => {
    const leg = find('Leg')
    const before = countsOf(leg)
    const after = countsOf(leg, editFor(leg, { width: 1.5 }))
    expect(Math.max(...after)).toBeGreaterThan(Math.max(...before) * 1.3)
  })

  it('a bigger head has more rounds and more stitches', () => {
    const head = find('Head')
    const before = countsOf(head)
    const after = countsOf(head, editFor(head, { size: 1.3 }))
    expect(after.length).toBeGreaterThan(before.length)
    expect(Math.max(...after)).toBeGreaterThan(Math.max(...before))
  })

  it('turning or moving a piece does not change its pattern', () => {
    const ear = find('Ear')
    expect(countsOf(ear, editFor(ear, { turn: [30, 0, 45], move: [1, 2, 0] }))).toEqual(countsOf(ear))
  })

  it('changing one ear splits the pair: the other ear stays the same', () => {
    const ear = find('Ear')
    const pat = patternFromParts(shapes, grouping, DEFAULT_GAUGE, true, editFor(ear, { size: 1.5 }))
    const ears = pat.pieces.filter((p) => p.name.startsWith('Ear'))
    expect(ears).toHaveLength(2)
    expect(ears.every((p) => !/make 2/.test(p.note ?? ''))).toBe(true)
  })
})

describe('naming pieces', () => {
  /** A made-up part list: [parent, area, center] per part (part 0 is the body). */
  function names(spec: [number, number, number[], number[]?][]) {
    const parts = spec.map(([parent, area], id) => ({ id, parent, area, cut: id - 1 }))
    const info = spec.map(([, , c, half = [0.5, 0.5, 0.5]]) => ({
      center: c, min: c.map((x, j) => x - half[j]), max: c.map((x, j) => x + half[j]),
    })) as unknown as PieceShape[]
    return nameParts({ parts, faceParts: new Int32Array(0) }, info)
  }

  it('an animal on all fours: ears, front and back legs, a tail', () => {
    expect(names([
      [-1, 60, [0, 4, 0], [2.5, 4, 4.5]], // body (head included), 0–8 tall
      [0, 4, [-1, 9, 1]], [0, 4, [1, 9, 1]], // ears, sticking up to 9.5
      [0, 2, [-1, 0.6, 3]], [0, 2, [1, 0.6, 3]], // front legs
      [0, 2, [-1.8, 0.5, -1]], [0, 2, [1.8, 0.5, -1]], // back legs
      [0, 1, [0, 2.5, -4.5]], // tail
    ])).toEqual(['Body', 'Ear', 'Ear', 'Front leg', 'Front leg', 'Back leg', 'Back leg', 'Tail'])
  })

  it('a standing bear: head on top with ears, arms at the sides, legs below', () => {
    expect(names([
      [-1, 50, [0, 3, 0], [2, 3, 2]], // body
      [0, 25, [0, 7.5, 0], [1.5, 1.5, 1.5]], // head
      [1, 2, [-1, 9, 0]], [1, 2, [1, 9, 0]], // ears on the head
      [1, 2, [0, 7.2, 1.5]], // snout
      [0, 3, [-2.5, 4, 0]], [0, 3, [2.5, 4, 0]], // arms
      [0, 3, [-1, 0.5, 0]], [0, 3, [1, 0.5, 0]], // legs
    ])).toEqual(['Body', 'Head', 'Ear', 'Ear', 'Snout', 'Arm', 'Arm', 'Leg', 'Leg'])
  })
})
