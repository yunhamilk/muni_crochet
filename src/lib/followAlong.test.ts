import { describe, expect, it } from 'vitest'
import { chartRounds } from './chart'
import { fillRings, layoutStitches, ringAxis, ringCenter, stepRuns, stuff, type Layout } from './followAlong'

// The classic amigurumi ball: 6, 12, 18, 24, 24, 24, 18, 12, 6.
const BALL = [6, 12, 18, 24, 24, 24, 18, 12, 6]
const SW = 0.5
const RH = 0.45

describe('stitch layout', () => {
  it('places one stitch per stitch of every round, in round order', () => {
    const chart = chartRounds(BALL, [], SW, RH)
    const lay = layoutStitches(chart, [], SW, RH)
    expect(lay.stitches).toHaveLength(BALL.reduce((a, b) => a + b, 0))
    BALL.forEach((n, k) => {
      expect(lay.roundStart[k + 1] - lay.roundStart[k]).toBe(n)
      for (let i = lay.roundStart[k]; i < lay.roundStart[k + 1]; i++) expect(lay.stitches[i].round).toBe(k)
    })
  })

  it('gives every stitch to exactly one step (an inc makes two)', () => {
    const chart = chartRounds(BALL, [], SW, RH)
    const lay = layoutStitches(chart, [], SW, RH)
    lay.rounds.forEach((steps, k) => {
      const made = steps.flatMap((s) => s.made)
      const expected = Array.from({ length: BALL[k] }, (_, i) => lay.roundStart[k] + i)
      expect(made).toEqual(expected)
      for (const s of steps) expect(s.made).toHaveLength(s.op === 'inc' ? 2 : 1)
    })
  })

  it('made-up rings are the right size and move on one round each', () => {
    const rings = fillRings(BALL, [], SW, RH)
    for (let k = 1; k < BALL.length; k++) {
      // Each ring is as long as its stitches.
      expect(rings[k].length).toBeCloseTo(BALL[k] * SW, 5)
      // Neighboring rings are about a round apart (never more than one row height plus the change in size).
      const gap = Math.hypot(...ringCenter(rings[k]).map((x, j) => x - ringCenter(rings[k - 1])[j]))
      expect(gap).toBeLessThanOrEqual(RH + 1e-9)
    }
    // The ball closes up: the last ring is above the first.
    expect(ringCenter(rings[BALL.length - 1])[1]).toBeGreaterThan(ringCenter(rings[0])[1])
  })

  it('made-up rings keep going the same way round as the traced ring before them', () => {
    // A traced ring (a circle in the y=1 plane) followed by closing rounds with no ring.
    const traced = fillRings([24], [], SW, RH)[0]
    const shifted = { ...traced, points: traced.points.map((x, i) => (i % 3 === 1 ? x + 1 : x)) }
    const rings = fillRings([24, 12, 6], [shifted, null, null], SW, RH)
    const a0 = ringAxis(rings[0])
    for (const r of rings.slice(1)) {
      const a = ringAxis(r)
      expect(a[0] * a0[0] + a[1] * a0[1] + a[2] * a0[2]).toBeGreaterThan(0.99)
    }
  })

  it('stitch directions are unit length and the tangent is across the growth', () => {
    const chart = chartRounds(BALL, [], SW, RH)
    const lay = layoutStitches(chart, [], SW, RH)
    for (const s of lay.stitches) {
      expect(Math.hypot(...s.tangent)).toBeCloseTo(1, 5)
      expect(Math.hypot(...s.growth)).toBeCloseTo(1, 5)
      expect(Math.abs(s.tangent[0] * s.growth[0] + s.tangent[1] * s.growth[1] + s.tangent[2] * s.growth[2])).toBeLessThan(1e-6)
    }
  })
})

describe('reading a round out', () => {
  it('groups "(sc 2, inc) x6" into runs', () => {
    const chart = chartRounds([12, 18], [], SW, RH)
    const lay = layoutStitches(chart, [], SW, RH)
    const runs = stepRuns(lay.rounds[1])
    expect(runs.map((r) => `${r.op}${r.count}`).join(' ')).toBe('sc1 inc1 '.repeat(6).trim())
    expect(runs[runs.length - 1].last).toBe(lay.rounds[1].length - 1)
  })
})

describe('worked-into links', () => {
  it('every stitch of the round before is worked into exactly once (twice for an inc)', () => {
    const chart = chartRounds(BALL, [], SW, RH)
    const lay = layoutStitches(chart, [], SW, RH)
    for (let k = 1; k < BALL.length; k++) {
      const uses = new Map<number, number>()
      lay.rounds[k].forEach((step) => {
        const parents = lay.stitches[step.made[0]].parents
        expect(parents).toHaveLength(step.op === 'dec' ? 2 : 1)
        for (const p of parents) {
          expect(lay.stitches[p].round).toBe(k - 1)
          uses.set(p, (uses.get(p) ?? 0) + 1)
        }
      })
      // Each old stitch is used by one step (an inc is one step making 2 stitches).
      expect(uses.size).toBe(BALL[k - 1])
      for (const v of uses.values()) expect(v).toBe(1)
    }
    for (let i = 0; i < BALL[0]; i++) expect(lay.stitches[i].parents).toEqual([])
  })
})

/** How far from round the piece is: spread of the stitches' distance from the middle, ÷ the average. */
function unroundness(lay: Layout): number {
  const c = [0, 0, 0]
  for (const s of lay.stitches) for (let j = 0; j < 3; j++) c[j] += s.pos[j] / lay.stitches.length
  const d = lay.stitches.map((s) => Math.hypot(s.pos[0] - c[0], s.pos[1] - c[1], s.pos[2] - c[2]))
  const mean = d.reduce((a, b) => a + b, 0) / d.length
  return Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length) / mean
}

describe('stuffing', () => {
  const lay = layoutStitches(chartRounds(BALL, [], SW, RH), [], SW, RH)

  it('no stuffing leaves the piece as it is', () => {
    expect(stuff(lay, 0, RH)).toBe(lay)
  })

  it('turns the plain ball pattern from a drum into a ball', () => {
    const before = unroundness(lay)
    const after = unroundness(stuff(lay, 1, RH))
    expect(after).toBeLessThan(before * 0.6)
  })

  it('more stuffing is rounder', () => {
    expect(unroundness(stuff(lay, 1, RH))).toBeLessThan(unroundness(stuff(lay, 0.3, RH)))
  })

  it('the fabric barely stretches: no stitch moves much more than its own size away from a neighbor', () => {
    const s = stuff(lay, 1, RH)
    for (let i = 0; i < lay.stitches.length; i++)
      for (const p of lay.stitches[i].parents) {
        const d0 = Math.hypot(...lay.stitches[i].pos.map((x, j) => x - lay.stitches[p].pos[j]))
        const d1 = Math.hypot(...s.stitches[i].pos.map((x, j) => x - s.stitches[p].pos[j]))
        expect(d1).toBeLessThan(d0 * 1.2 + 1e-9)
      }
  })

  it('stays in one piece: every stitch ends up near where it started', () => {
    const s = stuff(lay, 1, RH)
    for (let i = 0; i < lay.stitches.length; i++)
      expect(Math.hypot(...s.stitches[i].pos.map((x, j) => x - lay.stitches[i].pos[j]))).toBeLessThan(lay.radius)
  })
})

describe('openings and short rows in 3D', () => {
  it('chains over an opening are not joined to the round before', () => {
    const chart = chartRounds([6, 12, 18, 24, 24], [], SW, RH)
    chart[4] = { ...chart[4], ops: [...new Array(10).fill('sc'), ...new Array(4).fill('ch'), ...new Array(10).fill('sc')] }
    const lay = layoutStitches(chart, [], SW, RH)
    const chains = lay.rounds[4].filter((s) => s.op === 'ch')
    expect(chains).toHaveLength(4)
    for (const c of chains) expect(lay.stitches[c.made[0]].parents).toEqual([])
    // Everything else still is.
    for (const s of lay.rounds[4].filter((x) => x.op !== 'ch')) expect(lay.stitches[s.made[0]].parents).toHaveLength(1)
  })

  it('short rows make extra stitches, and the round works into the top of them', () => {
    const chart = chartRounds([6, 12, 18, 24, 24], [], SW, RH)
    chart[4] = { ...chart[4], tall: new Array(24).fill('hdc'), shortRows: [{ from: 5, to: 9, passes: 2 }] }
    const lay = layoutStitches(chart, [], SW, RH)
    const steps = lay.rounds[4]
    const short = steps.filter((s) => s.shortRow)
    expect(short).toHaveLength(10) // 2 passes over 5 stitches
    // The round still has its 24 stitches, plus the 10 short-row ones.
    expect(lay.roundStart[5] - lay.roundStart[4]).toBe(34)
    // The short rows come right before the stitches they're under.
    const firstShort = steps.findIndex((s) => s.shortRow)
    expect(steps.slice(0, firstShort).filter((s) => !s.shortRow)).toHaveLength(5)
    // The stitches over the patch go into the second pass, not the round before.
    const secondPass = new Set(short.filter((s) => s.shortRow!.pass === 1).flatMap((s) => s.made))
    for (const s of steps.slice(firstShort + 10, firstShort + 15)) expect(secondPass.has(lay.stitches[s.made[0]].parents[0])).toBe(true)
    // hdc stitches are drawn taller.
    expect(lay.stitches[steps[0].made[0]].height).toBe(1.5)
  })

  it('reads out short rows and tall stitches', () => {
    const chart = chartRounds([6, 12, 18, 24, 24], [], SW, RH)
    chart[4] = { ...chart[4], tall: [...new Array(12).fill('sc'), ...new Array(12).fill('hdc')], shortRows: [{ from: 14, to: 17, passes: 2 }] }
    const lay = layoutStitches(chart, [], SW, RH)
    const runs = stepRuns(lay.rounds[4]).map((r) => (r.shortRow ? `short${r.shortRow.pass}x${r.count}` : `${r.label}x${r.count}`))
    expect(runs).toEqual(['scx12', 'hdcx2', 'short0x4', 'short1x4', 'hdcx10'])
  })
})

describe('over a filled-in hole', () => {
  it('stitches go straight across instead of dipping into it', () => {
    // A round of 24 whose ring dips inward over a quarter of the way round (a hole there).
    const flat = fillRings([24], [], SW, RH)[0]
    const n = flat.points.length / 3
    const fake = new Uint16Array(n)
    const points = [...flat.points]
    for (let i = 0; i < n; i++) {
      const u = i / n
      if (u > 0.3 && u < 0.55) {
        fake[i] = 1
        for (const j of [0, 2]) points[i * 3 + j] *= 0.5 // pulled halfway in
      }
    }
    const ring = { ...flat, points, fake }
    const chart = chartRounds([24], [], SW, RH)
    const lay = layoutStitches(chart, [ring], SW, RH)
    const pos = lay.stitches.map((s) => s.pos)
    const over = pos.map((_, j) => (j + 0.5) / 24).map((u) => u > 0.32 && u < 0.53)
    const a = over.indexOf(true) - 1, b = over.lastIndexOf(true) + 1
    // Every stitch over the hole is on the straight line between the stitches either side.
    for (let j = a + 1; j < b; j++) {
      const t = (j - a) / (b - a)
      for (let q = 0; q < 3; q++) expect(pos[j][q]).toBeCloseTo(pos[a][q] + t * (pos[b][q] - pos[a][q]), 6)
    }
    // ...which is well outside the dip.
    const r = (p: number[]) => Math.hypot(p[0], p[2])
    expect(r(pos[Math.round((a + b) / 2)])).toBeGreaterThan(0.6 * r(pos[0]))
  })
})
