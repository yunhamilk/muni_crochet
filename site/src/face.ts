// The face from the drawing, laid on the front of the 3D preview. The AI only
// makes the shape, so without this every toy would be blank. Small marks well
// inside the outline (eyes, a mouth) count as the face; nothing is invented.

import type { Eyes } from './instructions'
import type { Toy } from './toy'

const N = 240

/** How far forward the toy reaches at each point of an N x N grid over its front (-Infinity = nothing there). */
function frontOf(toy: Toy): Float32Array {
  const { positions: p, index } = toy.mesh
  const { x, y, width, height } = toy.frame
  const z = new Float32Array(N * N).fill(-Infinity)
  const gx = (v: number) => ((p[v * 3] - x) / width + 0.5) * N
  const gy = (v: number) => (0.5 - (p[v * 3 + 1] - y) / height) * N
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]]
    const [ax, ay, bx, by, cx, cy] = [gx(a), gy(a), gx(b), gy(b), gx(c), gy(c)]
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (Math.abs(area) < 1e-9) continue
    for (let j = Math.max(0, Math.floor(Math.min(ay, by, cy))); j <= Math.min(N - 1, Math.ceil(Math.max(ay, by, cy))); j++)
      for (let i = Math.max(0, Math.floor(Math.min(ax, bx, cx))); i <= Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx))); i++) {
        const u = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / area
        const v = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / area
        if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue
        const d = p[a * 3 + 2] + u * (p[b * 3 + 2] - p[a * 3 + 2]) + v * (p[c * 3 + 2] - p[a * 3 + 2])
        if (d > z[j * N + i]) z[j * N + i] = d
      }
  }
  return z
}

interface Marks { marks: { mark: number[]; middle: number }[]; z: Float32Array }

/** The marks of the face, on an N x N grid over the toy's front. */
async function findMarks(picture: string, toy: Toy): Promise<Marks | null> {
  const img = new Image()
  img.src = picture
  await img.decode()
  const S = 800
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, S, S)
  ctx.drawImage(img, 0, 0, S, S)
  const px = ctx.getImageData(0, 0, S, S).data
  const dark = (i: number, j: number) => px[(Math.round(j) * S + Math.round(i)) * 4] < 128
  let [x0, x1, y0, y1] = [S, 0, S, 0]
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) if (dark(i, j)) { x0 = Math.min(x0, i); x1 = Math.max(x1, i); y0 = Math.min(y0, j); y1 = Math.max(y1, j) }
  if (x1 <= x0 || y1 <= y0) return null

  // Whiskers and other loose lines make the drawing wider than the model, which has none. Trim to the model's proportions.
  const wide = (y1 - y0) * (toy.frame.width / toy.frame.height)
  if (x1 - x0 > wide * 1.08) {
    const middle = (x0 + x1) / 2
    x0 = middle - wide / 2
    x1 = middle + wide / 2
  }
  // Now the drawing's outline and the model's outline cover the same box.
  const ink = new Uint8Array(N * N)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (dark(x0 + ((i + 0.5) / N) * (x1 - x0), y0 + ((j + 0.5) / N) * (y1 - y0))) ink[j * N + i] = 1
  const z = frontOf(toy)
  const marks: { mark: number[]; middle: number }[] = []
  for (let start = 0; start < ink.length; start++) {
    if (ink[start] !== 1) continue
    // One connected mark.
    const mark = [start]
    ink[start] = 2
    let [l, r, t, b] = [N, 0, N, 0]
    for (let k = 0; k < mark.length; k++) {
      const i = mark[k] % N, j = (mark[k] / N) | 0
      l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, j); b = Math.max(b, j)
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const q = (j + dj) * N + i + di
        if (i + di >= 0 && i + di < N && ink[q] === 1) { ink[q] = 2; mark.push(q) }
      }
    }
    if (mark.length < 14 || r - l > N * 0.3 || b - t > N * 0.2) continue
    if (mark.filter((q) => Number.isFinite(z[q])).length < mark.length * 0.98) continue
    // A big empty ring (round an eye, or a belly patch) isn't a feature by itself.
    if (r - l > N * 0.09 && b - t > N * 0.09 && mark.length < (r - l) * (b - t) * 0.35) continue
    marks.push({ mark, middle: (t + b) / 2 / N })
  }
  // The face is in about the top half; marks lower down are paws and tummies. (Unless that's all there is.)
  const top = marks.filter((m) => m.middle < 0.54)
  return { marks: top.length ? top : marks, z }
}

/** Where the drawing's eyes land on the body: which round, and how far apart. Null if it isn't clear. */
export async function eyesOf(picture: string, toy: Toy): Promise<Eyes | null> {
  const found = await findMarks(picture, toy)
  if (!found) return null
  const spots = found.marks.map(({ mark }) => {
    const xs = mark.map((q) => q % N), ys = mark.map((q) => (q / N) | 0)
    const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    return { x: (l + r) / 2, y: (t + b) / 2, size: mark.length, solid: mark.length / ((r - l + 1) * (b - t + 1)) }
  })
  // Two solid dots, side by side and about the same size.
  let best: [number, number] | null = null, score = 0
  for (let i = 0; i < spots.length; i++) for (let k = i + 1; k < spots.length; k++) {
    const [p, q] = [spots[i], spots[k]]
    if (Math.abs(p.y - q.y) > 0.03 * N || Math.abs(p.x - q.x) < 0.03 * N || Math.max(p.size, q.size) > 1.8 * Math.min(p.size, q.size) || Math.min(p.solid, q.solid) < 0.6) continue
    if (p.size + q.size > score) { score = p.size + q.size; best = [i, k] }
  }
  if (!best) return null
  const [p, q] = best.map((i) => spots[i])
  const height = toy.frame.y + (0.5 - (p.y + q.y) / 2 / N) * toy.frame.height
  const rings = toy.pieces[0].copies[0].rings
  const level = rings.map((r) => r.points.reduce((s, v, i) => (i % 3 === 1 ? s + v : s), 0) / (r.points.length / 3))
  const round = level.findIndex((y, k) => k + 1 < level.length && y <= height && level[k + 1] > height) + 1
  const apart = Math.round((Math.abs(p.x - q.x) / N) * toy.frame.width / toy.gauge.stitchWidth)
  return round > 0 && apart > 0 ? { round, apart } : null
}

/** The face as triangles (x, y, z in cm), or null if the drawing has none. */
export async function faceMesh(picture: string, toy: Toy): Promise<Float32Array | null> {
  const found = await findMarks(picture, toy)
  if (!found) return null
  const { z } = found
  const { x, y, width, height } = toy.frame
  const out: number[] = []
  for (const { mark } of found.marks) {
    // Follow the surface, smoothed, a little in front of the stitches.
    const at = (i: number, j: number) => {
      let sum = 0, n = 0
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const v = z[Math.min(N - 1, Math.max(0, j + dj)) * N + Math.min(N - 1, Math.max(0, i + di))]
        if (Number.isFinite(v)) { sum += v; n++ }
      }
      return [x + (i / N - 0.5) * width, y + (0.5 - j / N) * height, (n ? sum / n : 0) + 0.4]
    }
    for (const q of mark) {
      const i = q % N, j = (q / N) | 0
      const [a, bb, cc, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
      out.push(...a, ...d, ...bb, ...bb, ...d, ...cc)
    }
  }
  return out.length ? new Float32Array(out) : null
}
