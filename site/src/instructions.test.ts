/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EXAMPLES } from './examples'
import { TECHNIQUES, paintOrder } from './figures'
import { finishing, tell, assembly } from './instructions'
import { measure, unpack } from './pipeline'
import { buildToy, DEFAULT_GAUGE } from './toy'

describe('a round in plain words', () => {
  for (const x of EXAMPLES)
    it(`${x.name}: the words agree with the counts in every round`, () => {
      const b = readFileSync(`site/public/examples/${x.id}.bin`)
      const shape = unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
      const toy = buildToy(measure(shape, x.inches * 2.54, DEFAULT_GAUGE), x.inches * 2.54, DEFAULT_GAUGE)
      // Sewing covers every open piece once, and each says which round it goes on.
      const sewing = assembly(toy, null).filter((a) => a.piece !== undefined)
      expect(sewing.map((a) => a.piece).sort()).toEqual(toy.pieces.flatMap((p, i) => (p.open ? [i] : [])).sort())
      for (const a of sewing) expect(a.text).toMatch(/centre on round \d+/)
      for (const p of toy.pieces) {
        p.counts.forEach((count, i) => {
          const told = tell(p, i + 1)
          expect(told.words).not.toMatch(/in order/) // every round has its own plain words
          const before = p.counts[i - 1]
          if (i > 0 && count !== before) {
            expect(told.repeats).toBe(Math.abs(count - before))
            expect(told.needs[0]).toBe(count > before ? 'inc' : 'dec')
            // "1 sc in each of the next 2, then inc" x6 must use up the round before.
            const plain = Number(told.words.match(/each of the next (\d+)/)?.[1] ?? (told.words.startsWith('1 sc in the next') ? 1 : 0))
            expect((plain + (count > before ? 1 : 2)) * told.repeats).toBe(before)
          }
        })
        expect(finishing(p).length).toBeGreaterThan(2)
      }
    }, 20000)

  it('every figure can be drawn, back to front', () => {
    for (const t of TECHNIQUES) for (const f of t.figures) {
      const z = paintOrder(f).map((s) => s.z)
      expect(z.length).toBeGreaterThan(10)
      expect(z.every(Number.isFinite)).toBe(true)
      expect([...z].sort((a, b) => a - b)).toEqual(z)
    }
  })
})
