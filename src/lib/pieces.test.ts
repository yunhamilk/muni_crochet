import { describe, expect, it } from 'vitest'
import { SphereGeometry } from 'three'
import { placeMesh, weld } from './meshPrep'
import { closeOff, patternFromMesh, resampleAlongSurface, tidyCounts } from './pieces'
import { BEAR_BALLS, blobMesh } from './testShapes'

const UP = { up: '+Y' as const, tiltX: 0, tiltZ: 0 }

/** A sphere sized so its equator is 36 stitches at the default 0.5 cm gauge. */
function sphere36() {
  const r = (36 * 0.5) / (2 * Math.PI)
  const g = new SphereGeometry(r, 96, 48)
  const m = weld({ positions: Array.from(g.attributes.position.array), index: Array.from(g.index!.array) })
  return placeMesh(m, { ...UP, heightCm: 2 * r })
}

describe('patternFromMesh on a ball', () => {
  const { pieces, warnings, maxLoops } = patternFromMesh(sphere36())
  const counts = pieces[0].counts

  it('makes a single piece with no warnings', () => {
    expect(pieces).toHaveLength(1)
    expect(warnings).toEqual([])
    expect(maxLoops).toBe(1)
  })

  // The classic 36-stitch ball is 6, 12, 18, 24, 30, 36, 36 x6, 30, 24, 18, 12, 6
  // (18 rounds). A true sphere grows a bit more slowly than 6 per round near
  // the middle, so we allow an extra round or two of the same count.
  it('looks like the classic magic-ring ball: 6, 12, 18 ... 36 ... 12, 6', () => {
    expect(counts.slice(0, 3)).toEqual([6, 12, 18])
    expect(Math.max(...counts)).toBe(36)
    expect(counts.slice(-2)).toEqual([12, 6])
    for (const c of counts) expect(c % 6).toBe(0)
    expect(counts.length).toBeGreaterThanOrEqual(16)
    expect(counts.length).toBeLessThanOrEqual(20)
  })

  it('grows, then shrinks', () => {
    const peak = counts.indexOf(36)
    for (let i = 1; i <= peak; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1])
    for (let i = peak + 1; i < counts.length; i++) expect(counts[i]).toBeLessThanOrEqual(counts[i - 1])
  })

  it('without tidying, follows the shape stitch by stitch', () => {
    const exact = patternFromMesh(sphere36(), undefined, false).pieces[0].counts
    expect(exact[0]).toBe(6)
    expect(Math.max(...exact)).toBeGreaterThanOrEqual(35)
    expect(Math.max(...exact)).toBeLessThanOrEqual(36)
  })
})

describe('patternFromMesh on a standing bear (one surface with legs and ears)', () => {
  const bear = placeMesh(blobMesh(BEAR_BALLS), { ...UP, heightCm: 15 })
  const { pieces, warnings, maxLoops } = patternFromMesh(bear)
  const byName = (prefix: string) => pieces.filter((p) => p.name.startsWith(prefix))

  it('notices the separate parts and says so', () => {
    expect(maxLoops).toBeGreaterThanOrEqual(2)
    expect(warnings.join(' ')).toMatch(/more than one separate part/)
  })

  it('splits off two matching legs and two matching ears', () => {
    expect(byName('Main body')).toHaveLength(1)
    const [legs] = byName('Lower part')
    expect(legs.note).toMatch(/make 2/)
    expect(legs.note).toMatch(/sew on/)
    const [ears] = byName('Upper part')
    expect(ears.note).toMatch(/make 2/)
    expect(ears.note).toMatch(/tip down/)
  })

  it('makes the body the biggest piece, closed at both ends', () => {
    const body = byName('Main body')[0].counts
    expect(body[0]).toBe(6)
    expect(body[body.length - 1]).toBe(6)
    for (const p of pieces) expect(Math.max(...body)).toBeGreaterThanOrEqual(Math.max(...p.counts))
  })
})

describe('resampleAlongSurface', () => {
  it('adds flat increase rounds for a closed flat bottom', () => {
    // A straight tube of radius 3 cm, 4.5 cm tall, closed at the bottom:
    // the base is 3 cm across the surface, the side 4.5 cm → about 17 rounds of 0.45.
    const ys = Array.from({ length: 40 }, (_, i) => 0.05625 + i * 0.1125)
    const lens = ys.map(() => 2 * Math.PI * 3)
    const circs = resampleAlongSurface(ys, lens, true, 0.1125, 0.45)
    expect(circs.length).toBeGreaterThanOrEqual(16)
    expect(circs.length).toBeLessThanOrEqual(17)
    expect(circs[0]).toBeLessThan(circs[3]) // growing across the base
    expect(circs[circs.length - 1]).toBeCloseTo(2 * Math.PI * 3, 5)
  })

  it('starts at full size for an open start', () => {
    const circs = resampleAlongSurface([0, 1, 2], [10, 10, 10], false, 1, 0.5)
    expect(circs).toEqual([10, 10, 10, 10])
  })
})

describe('tidyCounts and closeOff', () => {
  it('snaps to multiples of 6 and ignores small wobbles', () => {
    expect(tidyCounts([6, 11, 19, 23, 26, 25, 31])).toEqual([6, 12, 18, 24, 24, 24, 30])
  })

  it('never more than doubles or halves', () => {
    expect(tidyCounts([6, 40])).toEqual([6, 12])
    expect(tidyCounts([6, 12, 24, 48, 6])).toEqual([6, 12, 24, 48, 24])
  })

  it('closes a wide end in halving rounds', () => {
    expect(closeOff([6, 12, 24, 30])).toEqual([6, 12, 24, 30, 15, 8, 6])
    expect(closeOff([6, 12, 24, 30], 6)).toEqual([6, 12, 24, 30, 18, 12, 6])
    expect(closeOff([6, 6])).toEqual([6, 6])
  })
})
