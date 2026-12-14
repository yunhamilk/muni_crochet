/// <reference types="node" />
import { chartRounds } from '../../src/lib/chart'
import { freeze, thaw } from './frozen'
import { buildToy } from './toy'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { shapeToText, textToShape } from './online'
import { measure, unpack } from './pipeline'
import { DEFAULT_GAUGE } from './toy'

it('a design kept online gives the same pattern as the original', async () => {
  const b = readFileSync('site/public/examples/owl.bin')
  const shape = unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
  const text = await shapeToText(shape)
  expect(text.length).toBeLessThan(500_000)
  const back = await textToShape(text)
  const counts = (s: typeof shape) => measure(s, 15, DEFAULT_GAUGE).pieces.map((p) => [p.name, ...p.counts])
  expect(counts(back)).toEqual(counts(shape))
}, 30000)

it('a checked pattern comes back the same, whatever the calculator does later', async () => {
  const circle = (r: number, y: number) => ({ points: Array.from({ length: 12 }, (_, i) => [Math.cos(i) * r, y, Math.sin(i) * r]).flat(), cum: [0, 1, 2, 3], length: 4.123456, closed: true })
  const counts = [6, 12, 12]
  const piece = { name: 'Hat', counts, chart: chartRounds(counts, [], 0.5, 0.45), rings: counts.map((_, i) => circle(i + 1, i)), copies: [counts.map((_, i) => circle(i + 1, i))], open: true, sew: 'Pull it down.', sewAt: 4 }
  const measured = { pieces: [piece], warnings: ['1 tiny piece was left out.'], positions: Float32Array.from([-3, 0, 0, 2, 0, 1, 0, 9, 0, 0, 5, -4, 0.1, 1, 0.1]) }
  const back = await thaw(await freeze({ heightCm: 20.32, gauge: DEFAULT_GAUGE, measured }))
  const [was, now] = [buildToy(measured, 20.32, DEFAULT_GAUGE), buildToy(back.measured, back.heightCm, back.gauge)]
  expect(now.pieces.map((p) => [p.name, p.make, p.counts, p.lines, p.sew, p.sewAt])).toEqual(was.pieces.map((p) => [p.name, p.make, p.counts, p.lines, p.sew, p.sewAt]))
  expect(now.notes).toEqual(was.notes)
  for (const k of ['x', 'y', 'size', 'width', 'height', 'around'] as const) expect(now.frame[k]).toBeCloseTo(was.frame[k], 3)
})
