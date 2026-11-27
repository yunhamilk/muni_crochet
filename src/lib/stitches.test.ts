import { describe, expect, it } from 'vitest'
import { formatPattern, roundBody, stitchCountsFromCircumferences } from './stitches'

// The classic 6-sc magic-ring sphere found in almost every amigurumi pattern.
const SPHERE = [6, 12, 18, 24, 30, 36, 36, 36, 36, 30, 24, 18, 12, 6]

describe('roundBody', () => {
  it('writes the standard increase rounds', () => {
    expect(roundBody(6, 12)).toBe('inc x6')
    expect(roundBody(12, 18)).toBe('(sc, inc) x6')
    expect(roundBody(18, 24)).toBe('(sc 2, inc) x6')
    expect(roundBody(30, 36)).toBe('(sc 4, inc) x6')
  })

  it('writes the standard decrease rounds', () => {
    expect(roundBody(36, 30)).toBe('(sc 4, dec) x6')
    expect(roundBody(18, 12)).toBe('(sc, dec) x6')
    expect(roundBody(12, 6)).toBe('dec x6')
  })

  it('spreads uneven changes as evenly as possible', () => {
    // 10 -> 14: four incs over 10 stitches = groups of 2,2,3,3
    expect(roundBody(10, 14)).toBe('(sc, inc) x2, (sc 2, inc) x2')
    // 7 -> 8: one inc
    expect(roundBody(7, 8)).toBe('sc 6, inc')
  })

  it('keeps the stitch count right', () => {
    // Count stitches produced by a body string, to check uneven cases too.
    const produced = (body: string) => {
      let total = 0
      for (const part of body.split(/, (?![^(]*\))/)) {
        const m = part.match(/^\(?(.*?)\)?(?: x(\d+))?$/)!
        const times = Number(m[2] ?? 1)
        let one = 0
        for (const s of m[1].split(', ')) {
          if (s === 'inc') one += 2
          else if (s === 'dec') one += 1
          else one += Number(s.split(' ')[1] ?? 1)
        }
        total += one * times
      }
      return total
    }
    for (let prev = 6; prev <= 40; prev++)
      for (let next = Math.ceil(prev / 2); next <= prev * 2; next++)
        if (next !== prev) expect(produced(roundBody(prev, next)), `${prev}->${next}`).toBe(next)
  })

  it('refuses impossible rounds', () => {
    expect(() => roundBody(6, 13)).toThrow()
    expect(() => roundBody(12, 5)).toThrow()
  })
})

describe('formatPattern', () => {
  it('writes the standard sphere', () => {
    expect(formatPattern(SPHERE)).toEqual([
      'Rnd 1: 6 sc in magic ring (6)',
      'Rnd 2: inc x6 (12)',
      'Rnd 3: (sc, inc) x6 (18)',
      'Rnd 4: (sc 2, inc) x6 (24)',
      'Rnd 5: (sc 3, inc) x6 (30)',
      'Rnd 6: (sc 4, inc) x6 (36)',
      'Rnd 7-9: sc around (36)',
      'Rnd 10: (sc 4, dec) x6 (30)',
      'Rnd 11: (sc 3, dec) x6 (24)',
      'Rnd 12: (sc 2, dec) x6 (18)',
      'Rnd 13: (sc, dec) x6 (12)',
      'Rnd 14: dec x6 (6)',
    ])
  })
})

describe('stitchCountsFromCircumferences', () => {
  it('starts at a magic ring and never more than doubles or halves', () => {
    const counts = stitchCountsFromCircumferences([1, 30, 60, 60, 5], 1)
    expect(counts).toEqual([6, 12, 24, 48, 24])
  })
})
