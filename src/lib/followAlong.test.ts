import { describe, expect, it } from 'vitest'
import { chartRounds } from './chart'
import { fillRings, layoutStitches, ringAxis, ringCenter, stepRuns } from './followAlong'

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
