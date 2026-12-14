// Follow Along: where every stitch of a piece sits in 3D, round by round, so
// the app can show the piece growing as it's crocheted.
//
// Each round already has its ring traced on the 3D piece (chart.ts). The
// round's stitches are spaced evenly along that ring, starting at the seam.
// Rounds with no ring (the closing rounds added after the model ends, or a
// pattern with no model at all) get a circle of the right size, one round
// further on from the round before.

import { fakeAt, nearestFraction, pointAt, type ChartRound, type Op, type Ring, type Tall } from './chart'
import { opLabel, TALL_HEIGHT } from './finish'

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
  /** The stitch(es) it was worked into (2 for a dec; none in round 1 or for a chain over an opening). */
  parents: number[]
  /** How tall, in sc rows (1 = sc, 1.5 = hdc, 2 = dc). */
  height: number
  /** Made in a short row (extra rows over part of the round). */
  shortRow?: boolean
}

/** One thing to do in a round ("sc", "hdc inc", "ch"...) and the stitches it makes. */
export interface Step {
  op: Op
  tall: Tall
  /** Indexes into the piece's stitch list. */
  made: number[]
  /** A stitch of a short row: which pass (0 = first) of how many. */
  shortRow?: { pass: number; passes: number }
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
      stitches.push({ round: k, pos, tangent: tangent as Vec3, growth: norm(growth) as Vec3, width: ring.length / r.count, parents: [], height: 1 })
    }
    // Over a filled-in hole (where a piece is sewn on) the ring follows a
    // made-up surface that dips into the hole; real fabric (and chains over an
    // opening) goes straight across, so put those stitches on a straight line
    // between the real ones either side.
    bridgeHoles(stitches, first, r.count, (j) => fakeAt(ring, (j + 0.5) / r.count))
    // Hand out the made stitches to the steps in order: an inc makes 2, the rest make 1.
    // Each step also works into the next 1 (sc, inc, ch) or 2 (dec) stitches of
    // the round before; a chain is NOT joined to them (that leaves the opening).
    // Short rows go back and forth over some stitches first: their stitches
    // are extra ones, added after the round's own.
    let next = first
    let into = k > 0 ? roundStart[k - 1] : 0
    const prevEnd = first - 1
    const tall = r.tall ?? r.ops.map((): Tall => 'sc')
    const blocks = new Map((r.shortRows ?? []).map((b) => [b.from, b]))
    // Stitch of the round before → the top short-row stitch over it (what the round's own stitch goes into).
    const over = new Map<number, number>()
    const steps: Step[] = []
    r.ops.forEach((op, i) => {
      const block = blocks.get(i)
      if (block && k > 0) {
        const under: number[] = []
        let q = into
        for (let o = block.from; o <= block.to; o++) for (let c = 0; c < (r.ops[o] === 'dec' ? 2 : 1); c++) under.push(Math.min(q++, prevEnd))
        for (let pass = 0; pass < block.passes; pass++) {
          const order = pass % 2 === 0 ? under : [...under].reverse()
          for (const p of order) {
            const below = over.get(p) ?? p
            const at = stitches[p].pos
            const top = pointAt(ring, nearestFraction(ring, at))
            const t = (pass + 1) / (block.passes + 1)
            const pos = [0, 1, 2].map((j) => at[j] + t * (top[j] - at[j])) as Vec3
            const idx = stitches.length
            stitches.push({ ...stitches[p], round: k, pos, parents: [below], height: 1, shortRow: true, tangent: (pass % 2 === 0 ? stitches[p].tangent : scale(stitches[p].tangent, -1)) as Vec3 })
            over.set(p, idx)
            steps.push({ op: 'sc', tall: 'sc', made: [idx], shortRow: { pass, passes: block.passes } })
          }
        }
      }
      const n = op === 'inc' ? 2 : 1
      const made = Array.from({ length: n }, (_, c) => Math.min(first + r.count - 1, next + c))
      next += n
      for (const m of made) stitches[m].height = TALL_HEIGHT[tall[i]]
      if (k > 0) {
        const used = (op === 'dec' ? [into, into + 1] : [into]).map((x) => Math.min(x, prevEnd))
        into += used.length
        const parents = op === 'ch' ? [] : used.map((x) => over.get(x) ?? x)
        for (const m of made) stitches[m].parents = parents
      }
      steps.push({ op, tall: tall[i], made })
    })
    rounds.push(steps)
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
 * Stitches first..first+count-1 go round a ring; those where `fake(j)` (over a
 * filled-in hole) are moved onto straight lines between the nearest real
 * stitches either side (going round).
 */
function bridgeHoles(stitches: Stitch[], first: number, count: number, fake: (j: number) => boolean) {
  const isFake = Array.from({ length: count }, (_, j) => fake(j))
  if (!isFake.some(Boolean) || isFake.every(Boolean)) return
  for (let j = 0; j < count; j++) {
    if (!isFake[j]) continue
    // The run of fake stitches this one is in, and the real ones either side.
    let a = j
    while (isFake[(a - 1 + count) % count]) a = (a - 1 + count) % count
    let b = j
    while (isFake[(b + 1) % count]) b = (b + 1) % count
    const before = (a - 1 + count) % count
    const after = (b + 1) % count
    const run = ((b - a + count) % count) + 1
    const P = stitches[first + before].pos, Q = stitches[first + after].pos
    for (let i = 0; i < run; i++) {
      const t = (i + 1) / (run + 1)
      const s = stitches[first + ((a + i) % count)]
      s.pos = [P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1]), P[2] + t * (Q[2] - P[2])]
      const dir = norm(sub(Q, P))
      if (len(dir) > 0) {
        s.tangent = dir as Vec3
        let g = sub(s.growth, scale(dir, dot(s.growth, dir)))
        if (len(g) < 1e-9) g = anyPerpendicular(dir)
        s.growth = norm(g) as Vec3
      }
      isFake[(a + i) % count] = false
    }
  }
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
export function circle(c: number[], axis: number[], toward: number[], r: number): Ring {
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

/** One run of the same step, e.g. "sc ×3", "hdc inc", "short row 1 over 8 st". */
export interface Run {
  /** What it's called: "sc", "hdc inc", "ch"... ("sc" in a short row). */
  label: string
  op: Op
  tall: Tall
  count: number
  /** Step indexes (inclusive) into the round's steps. */
  first: number
  last: number
  shortRow?: { pass: number; passes: number }
}

/** A round's steps grouped into runs, for reading out: "sc 3", "inc", "hdc 4", "ch 6"... */
export function stepRuns(steps: Step[]): Run[] {
  const runs: Run[] = []
  const key = (s: Step) => (s.shortRow ? `short ${s.shortRow.pass}` : opLabel(s.op, s.tall))
  steps.forEach((s, i) => {
    const last = runs[runs.length - 1]
    if (last && key(steps[last.last]) === key(s)) {
      last.count++
      last.last = i
    } else runs.push({ label: opLabel(s.op, s.tall), op: s.op, tall: s.tall, count: 1, first: i, last: i, ...(s.shortRow ? { shortRow: s.shortRow } : {}) })
  })
  return runs
}

// ---------------------------------------------------------------------------
// Stuffing.
//
// Unstuffed, a piece is only as round as its stitches make it: six increases
// a round lie flat, so a plain ball pattern comes out a drum (flat bottom,
// straight sides, flat top). Stuffing pushes the fabric out until it's round.
//
// Here every stitch is tied to its neighbors in the round and to the
// stitch(es) it was worked into, at the distance they start at. The stuffing
// pushes every stitch outward, away from the inside of the fabric. The ties
// barely stretch but bunch up easily (fabric gathers rather than stretching),
// so a flat bottom domes out while the piece keeps its size.

/** How stiff a tie is when stretched, and when squashed (fabric gathers easily). */
const STRETCH = 1
const SQUASH = 0.12
/** Push from full stuffing, per stitch per step, as a share of a row height. */
const PRESSURE = 0.03
/** Steps of the simulation, and how far each moves things. */
const STUFF_STEPS = 400
const STEP = 0.2

/**
 * The piece stuffed: `amount` from 0 (as crocheted) to 1 (firmly stuffed).
 * `open` pieces are left open at the last round (no drawstring there).
 */
export function stuff(layout: Layout, amount: number, rowHeight: number, open = false): Layout {
  const { stitches, roundStart } = layout
  const n = stitches.length
  if (amount <= 0 || n === 0) return layout
  const rounds = roundStart.length - 1
  const x = new Float64Array(n * 3)
  stitches.forEach((s, i) => x.set(s.pos, i * 3))
  const at = (i: number) => [x[i * 3], x[i * 3 + 1], x[i * 3 + 2]]
  // The ties: [a, b, rest length]. Next stitch in the round (wrapping round), and the stitch(es) worked into.
  const ties: [number, number, number][] = []
  const tie = (a: number, b: number) => ties.push([a, b, len(sub(at(a), at(b)))])
  for (let k = 0; k < rounds; k++) {
    const a = roundStart[k], b = roundStart[k + 1]
    // The round's own stitches are tied in a loop; short-row stitches only to
    // their neighbors in the same short row (and below).
    const own: number[] = []
    for (let i = a; i < b; i++) if (!stitches[i].shortRow) own.push(i)
    if (own.length > 1) own.forEach((i, j) => tie(i, own[(j + 1) % own.length]))
    for (let i = a; i < b; i++) {
      if (stitches[i].shortRow && i + 1 < b && stitches[i + 1].shortRow) tie(i, i + 1)
      for (const p of stitches[i].parents) tie(i, p)
    }
  }
  // The magic ring, and a closed piece's last round, are pulled shut round their middle.
  const closers: { from: number; to: number; rest: number[] }[] = []
  const closeRound = (k: number) => {
    const a = roundStart[k], b = roundStart[k + 1]
    const c = middle(a, b)
    closers.push({ from: a, to: b, rest: Array.from({ length: b - a }, (_, j) => len(sub(at(a + j), c))) })
  }
  function middle(a: number, b: number) {
    const c = [0, 0, 0]
    for (let i = a; i < b; i++) for (let j = 0; j < 3; j++) c[j] += x[i * 3 + j] / (b - a)
    return c
  }
  closeRound(0)
  if (!open && rounds > 1) closeRound(rounds - 1)

  // Which way is "out": the side of the fabric away from the middle of the piece, for most stitches.
  const normalAt = (i: number) => {
    const s = stitches[i]
    const k = s.round
    const a = roundStart[k], b = roundStart[k + 1]
    const prev = i > a ? i - 1 : b - 1
    const next = i + 1 < b ? i + 1 : a
    const t = sub(at(next), at(prev))
    const from = s.parents.length ? middleOf(s.parents) : middle(a, b)
    const g = sub(at(i), from)
    return norm(cross(t, g))
  }
  const middleOf = (ids: number[]) => {
    const c = [0, 0, 0]
    for (const i of ids) for (let j = 0; j < 3; j++) c[j] += x[i * 3 + j] / ids.length
    return c
  }
  const center = middle(0, n)
  let votes = 0
  for (let i = 0; i < n; i++) votes += Math.sign(dot(normalAt(i), sub(at(i), center)))
  const outward = votes >= 0 ? 1 : -1

  const push = amount * PRESSURE * rowHeight
  const f = new Float64Array(n * 3)
  for (let step = 0; step < STUFF_STEPS; step++) {
    f.fill(0)
    for (let i = 0; i < n; i++) {
      const nr = normalAt(i)
      for (let j = 0; j < 3; j++) f[i * 3 + j] += outward * push * nr[j]
    }
    for (const [a, b, rest] of ties) {
      const d = sub(at(b), at(a))
      const L = len(d)
      if (L < 1e-12) continue
      const e = L - rest
      const k = (e > 0 ? STRETCH : SQUASH) * e / L / 2
      for (let j = 0; j < 3; j++) {
        f[a * 3 + j] += k * d[j]
        f[b * 3 + j] -= k * d[j]
      }
    }
    for (const c of closers) {
      const m = middle(c.from, c.to)
      for (let i = c.from; i < c.to; i++) {
        const d = sub(m, at(i))
        const L = len(d)
        if (L < 1e-12) continue
        const e = L - c.rest[i - c.from]
        const k = (e > 0 ? STRETCH : SQUASH) * e / L
        for (let j = 0; j < 3; j++) f[i * 3 + j] += k * d[j]
      }
    }
    for (let i = 0; i < n * 3; i++) x[i] += STEP * f[i]
  }

  // The stitches in their new places, facing the new way.
  const moved: Stitch[] = stitches.map((s, i) => {
    const k = s.round
    const a = roundStart[k], b = roundStart[k + 1]
    const prev = i > a ? i - 1 : b - 1
    const next = i + 1 < b ? i + 1 : a
    let tangent = b - a > 1 ? norm(sub(at(next), at(prev))) : s.tangent
    if (!Number.isFinite(tangent[0])) tangent = s.tangent
    const from = s.parents.length ? middleOf(s.parents) : middle(a, b)
    let growth = sub(at(i), from)
    growth = sub(growth, scale(tangent, dot(growth, tangent)))
    if (len(growth) < 1e-9) growth = anyPerpendicular(tangent)
    return { ...s, pos: at(i) as Vec3, tangent: tangent as Vec3, growth: norm(growth) as Vec3 }
  })
  return { ...layout, stitches: moved }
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
