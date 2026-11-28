import { describe, expect, it } from 'vitest'
import { removeLooseLines, skeletonize } from './looseLines'

const W = 200, H = 200
const blank = () => new Uint8Array(W * H)
/** Draw a line `thick` pixels wide (a row of small squares). */
function line(m: Uint8Array, x0: number, y0: number, x1: number, y1: number, thick = 2) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) * 2
  for (let s = 0; s <= n; s++) {
    const x = Math.round(x0 + ((x1 - x0) * s) / n), y = Math.round(y0 + ((y1 - y0) * s) / n)
    for (let dy = 0; dy < thick; dy++) for (let dx = 0; dx < thick; dx++) m[(y + dy) * W + x + dx] = 1
  }
}
function circle(m: Uint8Array, cx: number, cy: number, r: number, thick = 2) {
  for (let a = 0; a < 360; a += 1) {
    const t = (a * Math.PI) / 180, u = ((a + 1) * Math.PI) / 180
    line(m, cx + r * Math.cos(t), cy + r * Math.sin(t), cx + r * Math.cos(u), cy + r * Math.sin(u), thick)
  }
}
function disc(m: Uint8Array, cx: number, cy: number, r: number) {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) m[(cy + y) * W + cx + x] = 1
}
const count = (m: Uint8Array) => m.reduce((a, b) => a + b, 0)
const at = (m: Uint8Array, x: number, y: number) => m[y * W + x]

/** A round head, thin outline, with whiskers poking out of the right cheek. */
function headWithWhiskers() {
  const m = blank()
  circle(m, 100, 100, 50, 2)
  line(m, 150, 100, 185, 92, 1) // whiskers start on the outline and stick out
  line(m, 150, 105, 186, 106, 1)
  line(m, 148, 112, 182, 122, 1)
  line(m, 30, 30, 45, 40, 1) // a stray mark, not touching anything
  disc(m, 80, 90, 5) // a filled-in eye
  return m
}

describe('skeletonize', () => {
  it('thins a thick line to 1 pixel wide', () => {
    const m = blank()
    line(m, 20, 100, 180, 100, 7)
    const s = skeletonize(m, W, H)
    for (let x = 40; x < 160; x += 10) {
      let col = 0
      for (let y = 90; y < 115; y++) col += at(s, x, y)
      expect(col).toBe(1)
    }
  })
})

describe('removeLooseLines', () => {
  it('erases nothing when switched off', () => {
    const m = headWithWhiskers()
    const r = removeLooseLines(m, W, H, 0)
    expect(r.count).toBe(0)
    expect(count(r.kept)).toBe(count(m))
  })

  it('erases whiskers and stray marks but keeps the thin outline and the eye', () => {
    const m = headWithWhiskers()
    const r = removeLooseLines(m, W, H, 60)
    expect(r.count).toBe(4) // 3 whiskers + 1 stray mark
    // whisker tips and the stray mark are gone
    expect(at(r.kept, 183, 93)).toBe(0)
    expect(at(r.kept, 180, 121)).toBe(0)
    expect(at(r.kept, 38, 35)).toBe(0)
    // the whole outline survives, even though it's thin
    for (let a = 0; a < 360; a += 15) {
      const x = Math.round(100 + 50 * Math.cos((a * Math.PI) / 180))
      const y = Math.round(100 + 50 * Math.sin((a * Math.PI) / 180))
      let near = 0
      for (let dy = -2; dy <= 3; dy++) for (let dx = -2; dx <= 3; dx++) near += at(r.kept, x + dx, y + dy)
      expect(near, `outline at ${a}°`).toBeGreaterThan(0)
    }
    // the eye is a blob, not a line, so it stays
    expect(at(r.kept, 80, 90)).toBe(1)
    // kept + removed = the original drawing
    expect(count(r.kept) + count(r.removed)).toBe(count(m))
  })

  it('a short setting only erases short lines', () => {
    const m = blank()
    circle(m, 100, 100, 40, 2)
    line(m, 140, 100, 155, 100, 1) // short whisker (~15 px)
    line(m, 100, 140, 100, 195, 2) // long tail (~55 px)
    const short = removeLooseLines(m, W, H, 25)
    expect(short.count).toBe(1)
    expect(at(short.kept, 100, 185)).toBe(1) // tail kept
    const long = removeLooseLines(m, W, H, 80)
    expect(long.count).toBe(2)
    expect(at(long.kept, 100, 185)).toBe(0) // tail erased too
  })

  it('never erases closed shapes, however thin or small', () => {
    const m = blank()
    circle(m, 60, 60, 12, 1)
    circle(m, 140, 140, 30, 1)
    const r = removeLooseLines(m, W, H, 500)
    expect(r.count).toBe(0)
    expect(count(r.kept)).toBe(count(m))
  })
})

describe('whiskers that cross the outline', () => {
  it('erases the part inside the face too', () => {
    const m = blank()
    circle(m, 100, 100, 50, 2)
    // three whiskers starting inside the face, meeting near the cheek, crossing the outline
    line(m, 130, 102, 190, 90, 1)
    line(m, 130, 104, 192, 104, 1)
    line(m, 130, 106, 188, 120, 1)
    const r = removeLooseLines(m, W, H, 70)
    for (const [x, y] of [[135, 101], [140, 104], [185, 104], [160, 98]]) expect(at(r.kept, x, y), `${x},${y}`).toBe(0)
    // the outline next to where they crossed is still there
    let near = 0
    for (let dy = -6; dy <= 6; dy++) for (let dx = -2; dx <= 3; dx++) near += at(r.kept, 150 + dx, 115 + dy)
    expect(near).toBeGreaterThan(0)
  })
})
