import { describe, expect, it } from 'vitest'
import { classicPattern, evenCounts } from './classic'
import { placeMesh } from './meshPrep'
import { partsFromCuts, preparePartModel, suggestCuts } from './parts'
import { BALL_BEAR, unionMesh } from './testShapes'

const pattern = (balls: [number, number, number, number][], heightCm: number) => {
  const model = preparePartModel(unionMesh(balls))
  const found = partsFromCuts(model, suggestCuts(model))
  return classicPattern(placeMesh(model.mesh, { up: '+Y', tiltX: 0, tiltZ: 0, heightCm }), found)
}

describe('classic style', () => {
  it('a plain ball is the standard pattern: 6, 12, 18 ... 36 ... 12, 6', () => {
    const { pieces } = pattern([[0.5, 0.5, 0.5, 0.3]], (36 * 0.5) / Math.PI)
    expect(pieces).toHaveLength(1)
    const { counts } = pieces[0]
    expect(counts.slice(0, 3)).toEqual([6, 12, 18])
    expect(Math.max(...counts)).toBe(36)
    expect(counts.slice(-2)).toEqual([12, 6])
  }, 30000)

  it('a ball bear: round body, limbs sewn on, only evenly spread sc, inc and dec', () => {
    const { pieces } = pattern(BALL_BEAR, 18)
    expect(pieces[0].name).toBe('Body')
    expect(pieces.length).toBeGreaterThanOrEqual(3)
    for (const p of pieces) {
      p.counts.forEach((c, i) => {
        expect(c % 6).toBe(0)
        if (i > 0) expect(Math.abs(c - p.counts[i - 1])).toBeLessThanOrEqual(6)
      })
      for (const r of p.chart!) expect(r.shaped || !!r.tall || !!r.shortRows || r.ops.includes('ch')).toBe(false)
      if (p.open) expect(p.sew).toMatch(/onto the body.* centre|against the body.* centre on round \d+ \(the edge reaches from about \d+ to \d+\)/)
    }
    expect(pieces.some((p) => p.note === 'make 2')).toBe(true)
  }, 30000)

  it('ignores one-step wobbles but keeps a real neck', () => {
    expect(evenCounts([6, 12, 12, 15.4, 15.4, 12, 12], false)).toEqual([6, 12, 12, 12, 12, 12, 12])
    const neck = evenCounts([6, 12, 18, 24, 24, 24, 18, 12, 12, 12, 18, 24, 24, 24, 24], false)
    expect(Math.min(...neck.slice(4))).toBe(12)
  })
})

describe('a toy wearing a hat', () => {
  // A snowman turned on a lathe: [radius, height] from the bottom up, and where the hat starts.
  const ball = (r: number, y: number, from: number, to: number) => Array.from({ length: 24 }, (_, i) => { const a = from + ((to - from) * i) / 23; return [r * Math.sin(a), y - r * Math.cos(a)] })
  const snowman = [...ball(5, 5, 0.02, 2.4), ...ball(3.6, 11.2, 0.95, 1.9)]
  const hat = [[4.4, 12.2], [4.4, 12.6], [4.2, 13.4], [3.8, 14.2], [3.2, 15], [2.4, 15.6], [1.3, 16], ...ball(1.3, 17.2, 1.2, 3.12)]
  const lathe = (outline: number[][], hatFrom: number) => {
    const n = 48, positions: number[] = [], index: number[] = [], faceParts: number[] = []
    for (const [r, y] of outline) for (let i = 0; i < n; i++) positions.push(r * Math.sin((i / n) * Math.PI * 2), y, r * Math.cos((i / n) * Math.PI * 2))
    for (let k = 0; k + 1 < outline.length; k++) for (let i = 0; i < n; i++) {
      const a = k * n + i, b = k * n + ((i + 1) % n)
      index.push(a, b, a + n, b, b + n, a + n)
      faceParts.push(k >= hatFrom ? 1 : 0, k >= hatFrom ? 1 : 0)
    }
    const area = [0, 0]
    faceParts.forEach((f, t) => {
      const [p, q, r] = [0, 1, 2].map((k) => positions.slice(index[t * 3 + k] * 3, index[t * 3 + k] * 3 + 3))
      const u = q.map((x, j) => x - p[j]), w = r.map((x, j) => x - p[j])
      area[f] += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2
    })
    return { mesh: { positions: Float32Array.from(positions), index: Uint32Array.from(index) }, found: { faceParts: Int32Array.from(faceParts), parts: area.map((a, id) => ({ id, parent: id - 1, area: a, cut: id - 1 })) } }
  }
  it('keeps the hat, with its bobble, and a round head under it', () => {
    const { mesh, found } = lathe([...snowman, ...hat], snowman.length)
    const { pieces, warnings } = classicPattern(mesh, found)
    expect(pieces.map((p) => p.name)).toEqual(['Body', 'Hat', 'Bobble'])
    expect(warnings).toEqual([])
    const [body, cap, bobble] = pieces
    // The hat is open, and wide enough to go over the head (3.6 cm across the middle: about 45 stitches).
    expect(cap.open).toBe(true)
    expect(cap.counts[cap.counts.length - 1]).toBeGreaterThanOrEqual(45)
    expect(Math.max(...bobble.counts)).toBeLessThanOrEqual(18)
    expect(body.counts[body.counts.length - 1]).toBe(6)
    expect(cap.sew).toMatch(/over the top of the head until the edge is at about round \d+/)
  })
})
