/// <reference types="node" />
import { nameOf, withLabels, type Toy } from './toy'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { stitchesMade, stitchesUsed } from '../../src/lib/chart'
import { EXAMPLES } from './examples'
import { measure, pack, unpack } from './pipeline'
import { buildToy, DEFAULT_GAUGE } from './toy'

const load = (id: string) => {
  const b = readFileSync(`site/public/examples/${id}.bin`)
  return unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}

describe('example designs', () => {
  for (const x of EXAMPLES)
    it(`${x.name}: every round uses up the round before and adds up`, () => {
      const shape = load(x.id)
      const toy = buildToy(measure(shape, x.inches * 2.54, DEFAULT_GAUGE), x.inches * 2.54, DEFAULT_GAUGE)
      expect(toy.pieces.length).toBeGreaterThan(1)
      for (const p of toy.pieces) {
        expect(p.counts[0]).toBe(6)
        p.chart.forEach((r, i) => {
          if (i === 0) return
          expect(stitchesUsed(r.ops)).toBe(p.counts[i - 1])
          expect(stitchesMade(r.ops)).toBe(p.counts[i])
        })
      }
      // Every copy of every piece goes round the way a right-handed crocheter works:
      // counterclockwise, looking at the outside with the magic ring towards you.
      for (const p of toy.pieces) p.copies.forEach(({ layout: { stitches, roundStart } }, n) => {
        const middle = (of: typeof stitches) => [0, 1, 2].map((j) => of.reduce((t, s) => t + s.pos[j], 0) / of.length)
        const ring = middle(stitches.slice(0, roundStart[1])), whole = middle(stitches)
        const turn = [0, 0, 0]
        for (let k = 0; k + 1 < roundStart.length; k++) {
          const round = stitches.slice(roundStart[k], roundStart[k + 1]), m = middle(round)
          round.forEach((s, i) => {
            const a = s.pos.map((v, j) => v - m[j]), b = round[(i + 1) % round.length].pos.map((v, j) => v - m[j])
            for (let j = 0; j < 3; j++) turn[j] += a[(j + 1) % 3] * b[(j + 2) % 3] - a[(j + 2) % 3] * b[(j + 1) % 3]
          })
        }
        expect(turn.reduce((t, v, j) => t + v * (ring[j] - whole[j]), 0), `${p.name} ${n + 1}`).toBeGreaterThan(0)
      })
      // Free: one small piece, whole, in plain sc, inc and dec, and a third of the others.
      expect(toy.free.whole).toBeGreaterThan(0)
      expect(toy.pieces[toy.free.whole].plain).toBe(true)
      toy.pieces.forEach((p, i) => expect(toy.free.rounds[i]).toBe(i === toy.free.whole ? p.counts.length : Math.ceil(p.counts.length / 3)))
    }, 20000)

  it('packing a shape and unpacking it gives the same shape', () => {
    const shape = load('bunny')
    const bytes = pack(shape)
    expect(unpack(bytes.buffer as ArrayBuffer)).toEqual(shape)
  })
})

it('never calls a little lump a head or a second body', () => {
  const piece = (name: string, most: number) => ({ name, counts: [6, most] })
  const toy = { pieces: [piece('Body', 66), piece('Head', 12), piece('Tail 2', 12), piece('Head 2', 48)] } as unknown as Toy
  expect(withLabels(toy, { Body: 'Body', 'Tail 2': 'Body', 'Head 2': 'Head' }).pieces.map(nameOf)).toEqual(['Body', 'Small piece 1', 'Small piece 2', 'Head'])
})
