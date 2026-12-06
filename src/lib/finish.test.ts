import { describe, expect, it } from 'vitest'
import { chartRounds, stitchesMade, stitchesUsed, type Ring } from './chart'
import { finishChart, opLabel, roundText } from './finish'

const SW = 0.5
const RH = 0.45

/** A ring round the y axis, radius r, starting at the back (−z), its height y(angle) going round. */
function ring(r: number, y: (a: number) => number, n = 96): Ring {
  const points: number[] = []
  const cum: number[] = []
  let len = 0
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const p = [r * Math.sin(a), y(a), -r * Math.cos(a)]
    if (i > 0) len += Math.hypot(p[0] - points[points.length - 3], p[1] - points[points.length - 2], p[2] - points[points.length - 1])
    cum.push(len)
    points.push(...p)
  }
  len += Math.hypot(points[0] - points[points.length - 3], points[1] - points[points.length - 2], points[2] - points[points.length - 1])
  return { points, cum, length: len, closed: true }
}

describe('openings', () => {
  it('chains across and skips the stitches where a piece is sewn on, keeping the count', () => {
    const chart = chartRounds([6, 12, 18, 24, 30, 36, 36, 36], [], SW, RH)
    const out = finishChart(chart, [], [{ round: 6, u: 0.5, size: 6, name: 'Arm' }], SW, RH)
    const r = out[6]
    // 6 cm round → a 6-stitch slot, opening to about 6 cm.
    expect(r.ops.filter((o) => o === 'ch')).toHaveLength(6)
    const first = r.ops.indexOf('ch')
    expect(r.ops.slice(first, first + 6).every((o) => o === 'ch')).toBe(true)
    expect(stitchesUsed(r.ops)).toBe(36)
    expect(stitchesMade(r.ops)).toBe(36)
    expect(r.text).toBe('sc 15, ch 6 (skip 6), sc 15')
    expect(r.notes?.join(' ')).toMatch(/opening for the arm/)
    expect(out[7].notes?.join(' ')).toMatch(/into the chains/)
  })

  it('moves the increases out from under the slot', () => {
    const chart = chartRounds([6, 12, 18, 24, 30, 36], [], SW, RH)
    const out = finishChart(chart, [], [{ round: 5, u: 0.3, size: 5, name: 'Ear' }], SW, RH)
    const r = out[5]
    expect(stitchesUsed(r.ops)).toBe(30)
    expect(stitchesMade(r.ops)).toBe(36)
    expect(r.ops.filter((o) => o === 'ch').length).toBeGreaterThanOrEqual(4)
    expect(r.ops.filter((o) => o === 'inc')).toHaveLength(6)
  })

  it('two openings in one round (two legs), each its own slot', () => {
    const chart = chartRounds([6, 12, 18, 24, 30, 36, 36], [], SW, RH)
    const out = finishChart(chart, [], [{ round: 6, u: 0.25, size: 4, name: 'Leg' }, { round: 6, u: 0.75, size: 4, name: 'Leg' }], SW, RH)
    const r = out[6]
    expect(r.text).toBe('sc 7, ch 4 (skip 4), sc 14, ch 4 (skip 4), sc 7')
    expect(stitchesMade(r.ops)).toBe(36)
  })

  it('in a round that is mostly increases, the ones under the slot move to wherever there is room', () => {
    const chart = chartRounds([6, 12, 18, 30], [], SW, RH)
    const out = finishChart(chart, [], [{ round: 3, u: 0.8, size: 3, name: 'Leg' }], SW, RH)
    const r = out[3]
    expect(r.ops.filter((o) => o === 'ch')).toHaveLength(3)
    expect(stitchesUsed(r.ops)).toBe(18)
    expect(stitchesMade(r.ops)).toBe(30)
  })

  it('a hole too big for the round just gets a note', () => {
    const chart = chartRounds([6, 12, 18], [], SW, RH)
    const out = finishChart(chart, [], [{ round: 1, u: 0.5, size: 20, name: 'Head' }], SW, RH)
    expect(out[1].ops.includes('ch')).toBe(false)
    expect(out[1].notes?.join(' ')).toMatch(/Sew the head on around here/)
  })
})

describe('stitch heights', () => {
  // Rounds of 36 round a ring of 36 stitches; the second one tilted by different amounts.
  const R = (36 * SW) / (2 * Math.PI)
  const prev = ring(R, () => 0)

  it('uses sc where the rows are one sc apart and taller stitches where they are farther', () => {
    // One sc higher at the front (a=π), two at the back (a=0).
    const tilted = ring(R, (a) => RH * (1.5 + 0.5 * Math.cos(a)))
    const out = finishChart(chartRounds([36, 36], [prev, tilted], SW, RH), [prev, tilted], [], SW, RH)
    const t = out[1].tall!
    expect(t).toHaveLength(36)
    // The seam (back) is first: dc there; sc at the front (the middle of the round); hdc between.
    expect(t[0]).toBe('dc')
    expect(t[18]).toBe('sc')
    expect(t[9]).toBe('hdc')
    expect(out[1].shortRows).toBeUndefined()
    expect(out[1].text).toMatch(/^dc \d+, hdc \d+, sc \d+, hdc \d+, dc \d+$/)
  })

  it('does not turn (short rows) when dc and a little stretch will do', () => {
    const steep = ring(R, (a) => RH * (2 + 1.2 * Math.cos(a))) // back: 3.2 rows, front: 0.8
    const out = finishChart(chartRounds([36, 36], [prev, steep], SW, RH), [prev, steep], [], SW, RH)
    expect(out[1].shortRows).toBeUndefined()
    expect(out[1].tall![0]).toBe('dc')
  })

  it('adds short rows only where even dc is far too short', () => {
    const steep = ring(R, (a) => RH * (2.6 + 2 * Math.cos(a))) // back: 4.6 rows, front: 0.6
    const out = finishChart(chartRounds([36, 36], [prev, steep], SW, RH), [prev, steep], [], SW, RH)
    const sr = out[1].shortRows!
    expect(sr.length).toBeGreaterThan(0)
    for (const s of sr) {
      expect(s.passes % 2).toBe(0)
      expect(stitchesUsed(out[1].ops.slice(s.from, s.to + 1))).toBeGreaterThanOrEqual(4)
    }
    expect(out[1].text).toMatch(/\[2 short rows over the next \d+ st\]/)
    // The count doesn't change.
    expect(stitchesMade(out[1].ops)).toBe(36)
  })

  it('leaves plain rounds written the usual way', () => {
    const flat = ring(R, () => RH)
    const out = finishChart(chartRounds([36, 36], [prev, flat], SW, RH), [prev, flat], [], SW, RH)
    expect(out[1].tall).toBeUndefined()
    expect(out[1].text).toBe('sc around')
  })

  it('names stitches the way patterns do', () => {
    expect(opLabel('inc', 'hdc')).toBe('hdc inc')
    expect(opLabel('dec', 'dc')).toBe('dc2tog')
    expect(opLabel('sc', 'hdc')).toBe('hdc')
    expect(roundText({ count: 3, ops: ['sc', 'sc', 'inc'], tall: ['hdc', 'hdc', 'sc'], shaped: false, text: '', length: 1 })).toBe('hdc 2, inc')
  })
})
