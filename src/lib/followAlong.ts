// Follow Along: where every stitch of a piece sits in 3D, round by round, so
// the app can show the piece growing as it's crocheted.
//
// Each round already has its ring traced on the 3D piece (chart.ts). The
// round's stitches are spaced evenly along that ring, starting at the seam.
// Rounds with no ring (the closing rounds added after the model ends, or a
// pattern with no model at all) get a circle of the right size, one round
// further on from the round before.

import { nearestFraction, pointAt, type ChartRound, type Op, type Ring } from './chart'

export type Vec3 = [number, number, number]

/** One stitch on the finished piece. */
export interface Stitch {
  /** Round it belongs to (0 = the magic ring round). */
  round: number
  pos: Vec3
  /** Along the round, the way you crochet. */
  tangent: Vec3
  /** Away from the round before (the way the fabric grows). */
  growth: Vec3
  /** Room each stitch has along its ring (ring length ÷ stitches). */
  width: number
}

/** One thing to do in a round ("sc", "inc", "dec") and the stitches it makes. */
export interface Step {
  op: Op
  /** Indexes into the piece's stitch list. */
  made: number[]
}

export interface Layout {
  stitches: Stitch[]
  /** Per round: its steps in order. */
  rounds: Step[][]
  /** Index of the first stitch of each round (and the total at the end). */
  roundStart: number[]
  /** Middle and size of the finished piece, to aim the camera. */
  center: Vec3
  radius: number
}

const TAU = Math.PI * 2
/** A made-up ring moves on at least this share of a row height, even when it grows or shrinks a lot. */
const MIN_RISE = 0.45
/** Points per made-up ring. */
const CIRCLE_POINTS = 48

/**
 * Every stitch of a piece in 3D. `rings[k]` is round k's ring (null or missing
 * where unknown). `chart` says what each round does.
 */
export function layoutStitches(chart: ChartRound[], rings: (Ring | null)[], stitchWidth: number, rowHeight: number): Layout {
  const full = fillRings(chart.map((r) => r.count), rings, stitchWidth, rowHeight)
  const stitches: Stitch[] = []
  const rounds: Step[][] = []
  const roundStart: number[] = []
  chart.forEach((r, k) => {
    const ring = full[k]
    const prev = k > 0 ? full[k - 1] : null
    const centroid = ringCenter(ring)
    roundStart.push(stitches.length)
    const first = stitches.length
    const eps = 0.25 / Math.max(1, r.count)
    for (let j = 0; j < r.count; j++) {
      const u = (j + 0.5) / r.count
      const pos = pointAt(ring, u) as Vec3
      const tangent = norm(sub(pointAt(ring, u + eps), pointAt(ring, u - eps)))
      // Grows away from the nearest point of the round before (round 1: away from the middle).
      const from = prev ? pointAt(prev, nearestFraction(prev, pos)) : centroid
      let growth = sub(pos, from)
      growth = sub(growth, scale(tangent, dot(growth, tangent)))
      if (len(growth) < 1e-9) growth = anyPerpendicular(tangent)
      stitches.push({ round: k, pos, tangent: tangent as Vec3, growth: norm(growth) as Vec3, width: ring.length / r.count })
    }
    // Hand out the made stitches to the steps in order: an inc makes 2, sc and dec make 1.
    let next = first
    rounds.push(r.ops.map((op) => {
      const n = op === 'inc' ? 2 : 1
      const made = Array.from({ length: n }, (_, i) => Math.min(first + r.count - 1, next + i))
      next += n
      return { op, made }
    }))
  })
  roundStart.push(stitches.length)
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const s of stitches) for (let j = 0; j < 3; j++) {
    min[j] = Math.min(min[j], s.pos[j])
    max[j] = Math.max(max[j], s.pos[j])
  }
  const center: Vec3 = stitches.length ? [0, 1, 2].map((j) => (min[j] + max[j]) / 2) as Vec3 : [0, 0, 0]
  const radius = stitches.length ? Math.max(0.5, len(sub(max, min)) / 2) : 1
  return { stitches, rounds, roundStart, center, radius }
}

/**
 * A ring for every round: the traced one where there is one, otherwise a
 * circle made up from the round before (or, with nothing before it, a small
 * circle at the origin around +Y).
 */
export function fillRings(counts: number[], rings: (Ring | null)[], stitchWidth: number, rowHeight: number): Ring[] {
  const out: Ring[] = []
  const madeUp = new Set<number>()
  const firstReal = rings.findIndex((r) => r != null && r.points.length >= 6)
  counts.forEach((count, k) => {
    const real = rings[k]
    if (real && real.points.length >= 6) {
      out.push(real)
      return
    }
    const radius = (count * stitchWidth) / TAU
    if (k === 0 || out.length === 0) {
      // Nothing before it: around the first traced ring's middle, or the origin.
      const c = firstReal >= 0 ? ringCenter(rings[firstReal]!) : [0, 0, 0]
      const axis = firstReal >= 0 ? ringAxis(rings[firstReal]!) : [0, 1, 0]
      out.push(circle(c, axis, anyPerpendicular(axis), radius))
      madeUp.add(k)
      return
    }
    const prev = out[k - 1]
    const pc = ringCenter(prev)
    const axis = ringAxis(prev) // the way the ring goes round (right-hand rule)
    // Which way along the axis is "on": away from round 1.
    const start = ringCenter(out[0])
    let forward = axis
    const away = sub(pc, start)
    if (len(away) > 1e-6 && dot(axis, away) < 0) forward = scale(axis, -1)
    if (len(away) <= 1e-6 && k >= 2) {
      // Still flat (round 1 to here all in one plane): grow toward the side the round before went.
      const back = sub(pc, ringCenter(out[k - 2]))
      if (len(back) > 1e-6 && dot(axis, back) < 0) forward = scale(axis, -1)
    }
    // After a traced ring, keep in step with its size (it may be a bit off its stitch count).
    const prevRadius = prev.length / TAU
    const r = madeUp.has(k - 1) ? radius : prevRadius * (count / counts[k - 1])
    // One round on along the fabric: partly sideways (r changes), the rest along the axis.
    // Real fabric never lies quite flat (it cups as it grows or shrinks), so it always moves on a bit.
    const along = Math.max(MIN_RISE * rowHeight, Math.sqrt(Math.max(0, rowHeight * rowHeight - (prevRadius - r) ** 2)))
    const c = add(pc, scale(forward, along))
    // Start at the same side as the round before (the seam).
    const seam = sub([prev.points[0], prev.points[1], prev.points[2]], pc)
    out.push(circle(c, axis, seam, r))
    madeUp.add(k)
  })
  return out
}

/** A closed circle around `axis` (going round by the right-hand rule), starting toward `toward`. */
function circle(c: number[], axis: number[], toward: number[], r: number): Ring {
  const a = norm(axis)
  let u = sub(toward, scale(a, dot(toward, a)))
  if (len(u) < 1e-9) u = anyPerpendicular(a)
  u = norm(u)
  const w = cross(a, u)
  const points: number[] = []
  const cum: number[] = []
  const step = (TAU * r) / CIRCLE_POINTS
  for (let i = 0; i < CIRCLE_POINTS; i++) {
    const t = (i / CIRCLE_POINTS) * TAU
    for (let j = 0; j < 3; j++) points.push(c[j] + r * (Math.cos(t) * u[j] + Math.sin(t) * w[j]))
    cum.push(i * step)
  }
  return { points, cum, length: TAU * r, closed: true }
}

/** Average of a ring's points. */
export function ringCenter(r: Ring): Vec3 {
  const n = r.points.length / 3
  const c: Vec3 = [0, 0, 0]
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) c[j] += r.points[i * 3 + j] / n
  return c
}

/** The ring's axis, by the right-hand rule of the way it goes round (Newell's method). */
export function ringAxis(r: Ring): number[] {
  const p = r.points
  const n = p.length / 3
  const a = [0, 0, 0]
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    a[0] += (p[i * 3 + 1] - p[j * 3 + 1]) * (p[i * 3 + 2] + p[j * 3 + 2])
    a[1] += (p[i * 3 + 2] - p[j * 3 + 2]) * (p[i * 3] + p[j * 3])
    a[2] += (p[i * 3] - p[j * 3]) * (p[i * 3 + 1] + p[j * 3 + 1])
  }
  return len(a) > 1e-12 ? norm(a) : [0, 1, 0]
}

/** Plain words for one step, e.g. "inc" → "2 sc in the next stitch". */
export const OP_WORDS: Record<Op, string> = {
  sc: '1 sc in the next stitch',
  inc: '2 sc in the same stitch (increase)',
  dec: 'sc the next 2 stitches together (decrease)',
}

/**
 * A round's steps grouped into runs, for reading out: "sc 3", "inc", "sc 3", "inc"...
 * `first` and `last` are step indexes (inclusive) into the round's steps.
 */
export function stepRuns(steps: Step[]): { op: Op; count: number; first: number; last: number }[] {
  const runs: { op: Op; count: number; first: number; last: number }[] = []
  steps.forEach((s, i) => {
    const last = runs[runs.length - 1]
    if (last && last.op === s.op) {
      last.count++
      last.last = i
    } else runs.push({ op: s.op, count: 1, first: i, last: i })
  })
  return runs
}

// ---------------------------------------------------------------------------
// Small vector helpers.

function add(a: number[], b: number[]): number[] {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}
function sub(a: number[], b: number[]): number[] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
function scale(a: number[], s: number): number[] {
  return [a[0] * s, a[1] * s, a[2] * s]
}
function dot(a: number[], b: number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
function cross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function len(a: number[]): number {
  return Math.hypot(a[0], a[1], a[2])
}
function norm(a: number[]): number[] {
  const l = len(a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
function anyPerpendicular(a: number[]): number[] {
  const t = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  return norm(cross(a, t))
}
