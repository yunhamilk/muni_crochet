import { describe, expect, it } from 'vitest'
import { SphereGeometry } from 'three'
import { chartPattern, chartRounds, demand, evenOps, maxLean, opsText, smoothDemand, type Ring, shapedOps, stitchesMade, stitchesUsed, traceRings, type ChartRound, type Op } from './chart'
import { buildTopology, geodesic } from './geodesic'
import { weld } from './meshPrep'
import { formatPattern, formatRound, stitchCountsFromCircumferences } from './stitches'
import { tidyCounts } from './pieces'

describe('stitch bookkeeping', () => {
  it('even rounds make and use the right number of stitches, like the written pattern', () => {
    for (let prev = 6; prev <= 60; prev += 3)
      for (const next of [prev, prev + 1, prev + 6, Math.min(prev * 2, prev + 17), Math.ceil(prev / 2), prev - 5]) {
        if (next < Math.ceil(prev / 2) || next > prev * 2) continue
        const ops = evenOps(prev, next)
        expect(stitchesUsed(ops)).toBe(prev)
        expect(stitchesMade(ops)).toBe(next)
        expect(ops.filter((o) => o !== 'sc')).toHaveLength(Math.abs(next - prev))
      }
  })

  it('shaped rounds always come out to the right count, whatever the demand', () => {
    let seed = 1
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let trial = 0; trial < 300; trial++) {
      const prev = 6 + Math.floor(rand() * 50)
      const next = Math.max(Math.ceil(prev / 2), Math.min(prev * 2, prev + Math.round((rand() - 0.5) * prev)))
      const dem = Array.from({ length: prev }, () => rand() * 2.5)
      const ops = shapedOps(dem, prev, Math.max(0, next - prev), Math.max(0, prev - next))
      expect(stitchesUsed(ops)).toBe(prev)
      expect(stitchesMade(ops)).toBe(next)
    }
  })

  it('shaped incs go where the demand is', () => {
    // 18 stitches, the extra room all in stitches 6–11.
    const dem = Array.from({ length: 18 }, (_, i) => (i >= 6 && i < 12 ? 1.5 : 1))
    const ops = shapedOps(dem, 18, 3, 0)
    const at = ops.flatMap((o, i) => (o === 'inc' ? [i] : []))
    expect(at).toHaveLength(3)
    for (const i of at) expect(i >= 6 && i < 12).toBe(true)
  })

  it('shaped decs go where there is too little room', () => {
    const dem = Array.from({ length: 24 }, (_, i) => (i >= 12 ? 0.6 : 0.95))
    const ops = shapedOps(dem, 24, 0, 4)
    let at = 0
    for (const o of ops) {
      if (o === 'dec') expect(at).toBeGreaterThanOrEqual(11)
      at += o === 'dec' ? 2 : 1
    }
    expect(stitchesMade(ops)).toBe(20)
  })

  it('writes shaped rounds as runs, grouping repeats', () => {
    const ops: Op[] = ['sc', 'sc', 'sc', 'inc', 'inc', 'sc', 'dec', 'dec', 'sc']
    expect(opsText(ops)).toBe('sc 3, inc x2, sc, dec x2, sc')
    const rep: Op[] = ['sc', 'inc', 'sc', 'sc', 'sc', 'inc', 'sc', 'sc', 'sc', 'inc', 'sc', 'sc']
    expect(opsText(rep)).toBe('sc, inc, (sc 3, inc) x2, sc 2')
  })
})

function sphere(r: number) {
  const g = new SphereGeometry(r, 96, 48)
  return weld({ positions: Array.from(g.attributes.position.array), index: Array.from(g.index!.array) })
}

/** Rings, counts and chart of a closed shape worked from its lowest point. */
function work(mesh: { positions: ArrayLike<number>; index?: ArrayLike<number> | null }, tidy = true, stitch = 0.5, row = 0.45) {
  const topo = buildTopology(mesh)
  let start = 0
  for (let v = 0; v < topo.vertexCount; v++) if (topo.positions[v * 3 + 1] < topo.positions[start * 3 + 1]) start = v
  const d = geodesic(topo, [start])
  let total = 0
  for (const x of d) total = Math.max(total, x)
  const rounds = Math.round(total / row)
  const levels = Array.from({ length: rounds }, (_, k) => ((k + 1) * total) / rounds)
  const rings = traceRings(topo, d, levels, [0, 0, -1])
  const exact = stitchCountsFromCircumferences(rings.map((r) => r?.length ?? 0), stitch)
  const counts = tidy ? tidyCounts(exact) : exact
  return { topo, rings, counts, chart: chartRounds(counts, rings, stitch, row) }
}

describe('a ball', () => {
  const r = 3
  const { rings, chart } = work(sphere(r))

  it('rings are closed and the right length', () => {
    const near = rings.slice(2, -3)
    for (const ring of near) expect(ring?.closed).toBe(true)
    // The ring at the middle is the equator.
    const eq = Math.max(...near.map((x) => x!.length))
    expect(eq).toBeCloseTo(2 * Math.PI * r, 0)
  })

  it('rings start at the back (the seam)', () => {
    for (const ring of rings.slice(2, -3)) expect(ring!.points[2]).toBeLessThan(-0.5)
  })

  it('rings go counterclockwise seen from outside the magic ring (right-handed crochet)', () => {
    const ring = rings[3]!
    // Seen from below (outside the bottom, where the magic ring is): turning about −y.
    const p = (i: number) => [ring.points[i * 3], ring.points[i * 3 + 2]] // x, z
    const a = p(0), b = p(Math.floor(ring.cum.length / 4))
    const turnY = a[1] * b[0] - a[0] * b[1] // y component of a × b in xz
    expect(turnY).toBeLessThan(0)
  })

  it('without tidying, still every round is even', () => {
    for (const rnd of work(sphere(r), false).chart) expect(rnd.shaped).toBe(false)
  })

  it('its written pattern is word for word the standard one', () => {
    const counts = chart.map((r) => r.count)
    expect(chartPattern(chart).map(formatRound)).toEqual(formatPattern(counts))
    expect(formatPattern(counts).slice(0, 3)).toEqual(['Rnd 1: 6 sc in magic ring (6)', 'Rnd 2: inc x6 (12)', 'Rnd 3: (sc, inc) x6 (18)'])
  })

  it('every round is spread evenly, as in a standard ball pattern', () => {
    for (const rnd of chart) expect(rnd.shaped).toBe(false)
    expect(chart[1].text).toBe('inc x6')
    expect(chart[2].text).toBe('(sc, inc) x6')
  })
})

describe('a ball with a round belly at the front', () => {
  // The front half (+z) bulges out 1.7 times as far as the back.
  const g = new SphereGeometry(3, 96, 48)
  const pos = Array.from(g.attributes.position.array)
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 2] > 0) pos[i + 2] *= 1.7
  const belly = weld({ positions: pos, index: Array.from(g.index!.array) })
  const tidy = work(belly).chart
  const exact = work(belly, false).chart
  /** Where (0–1 from the seam) each inc or dec of a round sits. */
  const where = (rnd: ChartRound, op: Op) => {
    const total = stitchesUsed(rnd.ops)
    let at = 0
    const out: number[] = []
    for (const o of rnd.ops) {
      const used = o === 'dec' ? 2 : 1
      if (o === op) out.push((at + used / 2) / total)
      at += used
    }
    return out
  }
  const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length

  it('only a few rounds need special placement (most are even)', () => {
    for (const chart of [tidy, exact]) {
      const shaped = chart.filter((r) => r.shaped).length
      expect(shaped).toBeGreaterThanOrEqual(1)
      expect(shaped).toBeLessThanOrEqual(chart.length / 4)
    }
  })

  it('where the belly curves back in at the top, the decs are at the front (half way round from the seam)', () => {
    for (const chart of [tidy, exact])
      for (const rnd of chart.filter((r) => r.shaped && where(r, 'dec').length >= 2))
        expect(Math.abs(mean(where(rnd, 'dec')) - 0.5)).toBeLessThan(0.2)
  })

  it('still makes the right number of stitches every round', () => {
    for (const chart of [tidy, exact])
      chart.forEach((rnd, k) => {
        if (k === 0) return
        expect(stitchesUsed(rnd.ops)).toBe(chart[k - 1].count)
        expect(stitchesMade(rnd.ops)).toBe(rnd.count)
      })
  })
})

describe('lopsided rounds', () => {
  /** A ring of radius r round the y axis at height y, its middle moved dx along x, starting at the back (−z). */
  function ring(r: number, y: number, dx: number, n = 144): Ring {
    const points: number[] = []
    const cum: number[] = []
    let len = 0
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const p = [dx + r * Math.sin(a), y, -r * Math.cos(a)]
      if (i > 0) len += Math.hypot(p[0] - points[points.length - 3], p[1] - points[points.length - 2], p[2] - points[points.length - 1])
      cum.push(len)
      points.push(...p)
    }
    len += Math.hypot(points[0] - points[points.length - 3], points[1] - points[points.length - 2], points[2] - points[points.length - 1])
    return { points, cum, length: len, closed: true }
  }

  it('pairs incs (where it grows) with decs (where it shrinks) so the stitches stay over their places', () => {
    // Same size, but the next round leans toward +x: no change in count, yet
    // one side needs more stitches and the other fewer.
    const R = (36 * 0.5) / (2 * Math.PI)
    const a = ring(R, 0, 0)
    const b = ring(R, 0.45, 0.35 * R)
    const sm = smoothDemand(demand(a, b, 36, 36, 0.45 * 3)!)
    expect(maxLean(evenOps(36, 36), sm)).toBeGreaterThan(1)
    const r = chartRounds([36, 36], [a, b], 0.5, 0.45)[1]
    expect(r.ops).toContain('inc')
    expect(r.ops).toContain('dec')
    expect(stitchesUsed(r.ops)).toBe(36)
    expect(stitchesMade(r.ops)).toBe(36)
    expect(maxLean(r.ops, sm)).toBeLessThanOrEqual(0.75)
  })

  it('leaves a round that is the same all the way round as plain sc', () => {
    const R = (36 * 0.5) / (2 * Math.PI)
    const r = chartRounds([36, 36], [ring(R, 0, 0), ring(R, 0.45, 0)], 0.5, 0.45)[1]
    expect(r.text).toBe('sc around')
  })
})
