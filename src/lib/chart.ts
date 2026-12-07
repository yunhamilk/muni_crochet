// The flat stitch chart: each piece cut open along ONE line (the seam, at the
// back, where the rounds start) and unrolled, like cutting a party hat open.
// Every round becomes a row, and every stitch a mark in that row.
//
// The chart also decides WHERE in a round the increases and decreases go.
// The stitch count per round only says how many there are. On a ball they
// are spread evenly: "(sc 2, inc) x6". On a head with a snout the next ring is
// longer at the front than at the back, so the increases should bunch up at
// the front: "sc 8, inc x4, sc 6".
//
// How:
// 1. Trace every round's ring on the 3D piece (the points one round-height
//    further from the magic ring than the last ring), starting at the seam and
//    going around the way a right-handed crocheter works (counterclockwise,
//    looking at the outside).
// 2. For every stitch of a round, measure how much of the next ring sits over
//    it ("demand": 1 = one stitch, 1.5 = a stitch and a half).
// 3. Where demand is above 1 the fabric has to grow: increases go there.
//    Where it's below 1 it has to shrink: decreases go there.
// 4. If demand is about the same all round, spread them evenly, the classic way.

import { roundBody, type PatternRound } from './stitches'
import type { Topology } from './geodesic'

/** One ring on the piece: a closed (or, at an open edge, unclosed) line of points starting at the seam. */
export interface Ring {
  /** x,y,z of each point. */
  points: number[]
  /** Distance along the ring to each point (cum[0] = 0). */
  cum: number[]
  /** Total length (for a closed ring, including the way back to the start). */
  length: number
  closed: boolean
  /**
   * Per point: where the ring (from this point to the next) runs over a
   * filled-in hole, not real fabric, which one: 1 + (its middle point − the
   * first filled-in point); 0 on real fabric. (See traceRings.)
   */
  fake?: Uint16Array
}

/**
 * What to do in one stitch (or two, for a dec) of the previous round.
 * 'ch' = chain 1 and skip that stitch (to leave an opening; see finish.ts).
 */
export type Op = 'sc' | 'inc' | 'dec' | 'ch'

/** How tall a stitch is: single, half double or double crochet (see finish.ts). */
export type Tall = 'sc' | 'hdc' | 'dc'

/** Short rows: `passes` extra rows worked back and forth over ops `from`..`to` before working them. */
export interface ShortRows {
  from: number
  to: number
  passes: number
}

export interface ChartRound {
  /** Stitches at the end of the round. */
  count: number
  /** What to do in each stitch of the previous round, from the seam. */
  ops: Op[]
  /** True when the incs/decs follow the shape rather than being spread evenly. */
  shaped: boolean
  /** The written instruction (without "Rnd N:" or the count). */
  text: string
  /** Ring length, cm (how wide this row is in the flat chart). */
  length: number
  /** Each op's stitch height (missing = all sc). */
  tall?: Tall[]
  /** Short-row patches in this round. */
  shortRows?: ShortRows[]
  /** Things to tell the crocheter about this round (openings...). */
  notes?: string[]
}

// ---------------------------------------------------------------------------
// 1. Tracing the rings.

/**
 * The ring at each level of surface distance `d`, starting at the seam. The
 * seam is the point of each ring farthest toward `seamDir` (e.g. the back).
 * `outward` is +1 if the mesh triangles face outward (counterclockwise seen
 * from outside), -1 if they face in. Null where there's no ring. Points from
 * `real` on are the middles of filled-in holes (each hole is a fan of
 * triangles round one): the ring's points over them are marked with which hole.
 */
export function traceRings(topo: Topology, d: ArrayLike<number>, levels: number[], seamDir: number[], outward = 1, real = Infinity): (Ring | null)[] {
  const { positions: p, index } = topo
  const n = topo.vertexCount
  // Per level: segments as [fromEdgeKey, toEdgeKey] with their points.
  const segs: Seg[][] = levels.map(() => [])
  const crossing = (L: number, u: number, w: number, du: number, dw: number) => {
    const f = (L - du) / (dw - du)
    return [0, 1, 2].map((j) => p[u * 3 + j] + f * (p[w * 3 + j] - p[u * 3 + j]))
  }
  for (let t = 0; t < index.length; t += 3) {
    const v = [index[t], index[t + 1], index[t + 2]]
    const dv = [d[v[0]], d[v[1]], d[v[2]]]
    if (!dv.every(Number.isFinite)) continue
    const lo = Math.min(...dv)
    const hi = Math.max(...dv)
    // Face normal (from the triangle's winding).
    const e1 = [0, 1, 2].map((j) => p[v[1] * 3 + j] - p[v[0] * 3 + j])
    const e2 = [0, 1, 2].map((j) => p[v[2] * 3 + j] - p[v[0] * 3 + j])
    const nrm = cross(e1, e2)
    for (let i = lowerBound(levels, lo); i < levels.length && levels[i] < hi; i++) {
      const L = levels[i]
      const ends: { key: number; pt: number[] }[] = []
      const far = [0, 0, 0]
      let farN = 0
      for (let k = 0; k < 3; k++) {
        const a = k, b = (k + 1) % 3
        if ((dv[a] <= L && dv[b] > L) || (dv[b] <= L && dv[a] > L)) {
          const u = v[a], w = v[b]
          ends.push({ key: u < w ? u * n + w : w * n + u, pt: crossing(L, u, w, dv[a], dv[b]) })
        }
        if (dv[k] > L) {
          for (let j = 0; j < 3; j++) far[j] += p[v[k] * 3 + j]
          farN++
        }
      }
      if (ends.length !== 2 || farN === 0) continue
      let [A, B] = ends
      // Go so that the magic ring is on the left (seen from outside): that's
      // counterclockwise around it, the way right-handed crochet goes.
      const t3 = [0, 1, 2].map((j) => B.pt[j] - A.pt[j])
      const mid = [0, 1, 2].map((j) => (A.pt[j] + B.pt[j]) / 2)
      const g = [0, 1, 2].map((j) => far[j] / farN - mid[j])
      if (outward * dot(cross(nrm, t3), g) > 0) [A, B] = [B, A]
      const top = Math.max(v[0], v[1], v[2])
      segs[i].push({ from: A.key, to: B.key, a: A.pt, b: B.pt, fake: top >= real ? top - real + 1 : 0 })
    }
  }
  return segs.map((s) => (s.length ? chain(s, seamDir) : null))
}

/** A piece of a ring inside one triangle, between two of its edges. */
interface Seg {
  from: number
  to: number
  a: number[]
  b: number[]
  /** In a filled-in hole: which (see Ring.fake), or 0. */
  fake: number
}

/** Join a level's segments into lines, keep the longest, and start it at the seam. */
function chain(segs: Seg[], seamDir: number[]): Ring | null {
  const byFrom = new Map<number, number>()
  const hasIncoming = new Set<number>()
  segs.forEach((s, i) => {
    byFrom.set(s.from, i)
    hasIncoming.add(s.to)
  })
  const used = new Uint8Array(segs.length)
  // fakes[k]: the stretch of ring from point k to the next is over a filled-in hole.
  let best: { pts: number[][]; fakes: number[]; closed: boolean; len: number } | null = null
  // Unclosed lines first (start where nothing leads in), then closed loops.
  const order = segs.map((_, i) => i).sort((a, b) => Number(hasIncoming.has(segs[a].from)) - Number(hasIncoming.has(segs[b].from)))
  for (const s0 of order) {
    if (used[s0]) continue
    const pts = [segs[s0].a]
    const fakes: number[] = []
    let i = s0
    let closed = false
    for (;;) {
      used[i] = 1
      pts.push(segs[i].b)
      fakes.push(segs[i].fake)
      const next = byFrom.get(segs[i].to)
      if (next === undefined) break
      if (next === s0) {
        closed = true
        pts.pop() // the last point is the first one again
        break
      }
      if (used[next]) break
      i = next
    }
    let len = 0
    for (let k = 1; k < pts.length; k++) len += dist(pts[k - 1], pts[k])
    if (closed) len += dist(pts[pts.length - 1], pts[0])
    if (!best || len > best.len) best = { pts, fakes, closed, len }
  }
  if (!best || best.pts.length < 3) return null
  let pts = best.pts
  let fakes = best.fakes
  if (best.closed) {
    // Start at the seam: the point farthest toward seamDir from the ring's middle.
    const c = [0, 0, 0]
    for (const q of pts) for (let j = 0; j < 3; j++) c[j] += q[j] / pts.length
    let s = 0
    let sBest = -Infinity
    pts.forEach((q, k) => {
      const v = dot([q[0] - c[0], q[1] - c[1], q[2] - c[2]], seamDir)
      if (v > sBest) {
        sBest = v
        s = k
      }
    })
    pts = [...pts.slice(s), ...pts.slice(0, s)]
    fakes = [...fakes.slice(s), ...fakes.slice(0, s)]
  }
  const cum = [0]
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + dist(pts[k - 1], pts[k]))
  const length = cum[cum.length - 1] + (best.closed ? dist(pts[pts.length - 1], pts[0]) : 0)
  const ring: Ring = { points: pts.flat(), cum, length, closed: best.closed }
  if (fakes.some(Boolean)) ring.fake = Uint16Array.from(pts.map((_, k) => fakes[k] ?? 0))
  return ring
}

/** Is the ring at fraction `u` over a filled-in hole (not real fabric)? */
export function fakeAt(r: Ring, u: number): boolean {
  if (!r.fake) return false
  const s = (((u % 1) + 1) % 1) * r.length
  const k = Math.max(0, upperBound(r.cum, s) - 1)
  return r.fake[Math.min(k, r.fake.length - 1)] !== 0
}

/** The point at fraction `u` (0–1) of the way around a ring. */
export function pointAt(r: Ring, u: number): number[] {
  const s = (((u % 1) + 1) % 1) * r.length
  let k = upperBound(r.cum, s) - 1
  const m = r.cum.length
  const P = (i: number) => [r.points[(i % m) * 3], r.points[(i % m) * 3 + 1], r.points[(i % m) * 3 + 2]]
  const a = P(k)
  const b = k + 1 < m ? P(k + 1) : r.closed ? P(0) : a
  const segLen = (k + 1 < m ? r.cum[k + 1] : r.length) - r.cum[k]
  const f = segLen > 0 ? Math.min(1, (s - r.cum[k]) / segLen) : 0
  return [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])]
}

/** Fraction (0–1) of the way around `r` of the point on `r` nearest to `q`. */
export function nearestFraction(r: Ring, q: number[], dist?: { d: number }): number {
  const m = r.cum.length
  let bestD = Infinity
  let bestS = 0
  const segs = r.closed ? m : m - 1
  for (let k = 0; k < segs; k++) {
    const i = k * 3
    const j = ((k + 1) % m) * 3
    const ax = r.points[i], ay = r.points[i + 1], az = r.points[i + 2]
    const bx = r.points[j] - ax, by = r.points[j + 1] - ay, bz = r.points[j + 2] - az
    const qx = q[0] - ax, qy = q[1] - ay, qz = q[2] - az
    const bb = bx * bx + by * by + bz * bz
    const f = bb > 0 ? Math.max(0, Math.min(1, (qx * bx + qy * by + qz * bz) / bb)) : 0
    const dd = (qx - f * bx) ** 2 + (qy - f * by) ** 2 + (qz - f * bz) ** 2
    if (dd < bestD) {
      bestD = dd
      const segLen = (k + 1 < m ? r.cum[k + 1] : r.length) - r.cum[k]
      bestS = r.cum[k] + f * segLen
    }
  }
  if (dist) dist.d = Math.sqrt(bestD)
  return r.length > 0 ? bestS / r.length : 0
}

// ---------------------------------------------------------------------------
// 2–4. Placing the stitches.

/**
 * Follow the shape only if that moves the incs (or decs) by at least this
 * many from where the even spread would put them. Below that, even is just
 * as good and easier to follow.
 */
const MOVES = 1
/** A stitch may sit this far (in stitches) to the side of where the shape wants it. */
const LEAN_OK = 0.5
/** Each extra inc/dec pair must cut the worst lean by this much (in stitches) to be worth it. */
const PAIR_COST = 0.25
/** At most this many extra inc/dec pairs in one round. */
const MAX_PAIRS = 6

/**
 * How far the stitches of a round end up to the side of where they belong,
 * at worst (in stitches): going round, the stitches made so far against the
 * stitches the shape wants over the stitches used so far.
 */
export function maxLean(ops: Op[], dem: number[]): number {
  let used = 0
  let made = 0
  let want = 0
  let worst = 0
  for (const op of ops) {
    const n = op === 'dec' ? 2 : 1
    for (let q = 0; q < n; q++) want += dem[used + q] ?? 1
    used += n
    made += op === 'inc' ? 2 : 1
    worst = Math.max(worst, Math.abs(made - want))
  }
  return worst
}
/** Rings don't line up if more than FAR_SHARE of the next ring is over FAR round-heights from the previous one. */
const FAR = 1.8
/**
 * Rounds sit up to this many sc rows apart on their long side (taller
 * stitches fill the gap; see roundField's roundLevels), so that's the gap
 * the line-up check allows for.
 */
const WIDEST_GAP = 3
const FAR_SHARE = 0.03
/** Samples per new stitch when measuring demand. */
const SAMPLES = 16

/**
 * How many stitches of the next ring sit over each stitch of the previous
 * ring (`prevCount` stitches spaced evenly around `prev`). Adds up to `nextCount`.
 *
 * Null if the two rings don't line up: neighboring rings are one round apart
 * everywhere, so if part of the next ring is much farther than `gap` from the
 * previous one, the rings jumped (onto a lump, or across a filled-in hole) and
 * "which stitch is under which" means nothing there.
 */
export function demand(prev: Ring, next: Ring, prevCount: number, nextCount: number, gap = Infinity): number[] | null {
  const out = new Array(prevCount).fill(0)
  const m = nextCount * SAMPLES
  const dist = { d: 0 }
  let far = 0
  for (let k = 0; k < m; k++) {
    const v = (k + 0.5) / m
    const u = nearestFraction(prev, pointAt(next, v), dist)
    // Over a filled-in hole (where a piece is sewn on) a long way is expected.
    if (dist.d > FAR * gap && !fakeAt(next, v)) far++
    out[Math.min(prevCount - 1, Math.floor(u * prevCount))] += 1 / SAMPLES
  }
  return far > m * FAR_SHARE ? null : out
}

/**
 * A smooth version of the demand around the ring: the average plus a few
 * gentle waves ("more on one side", "on two opposite sides", "on three").
 * That keeps the real shape (a snout at the front, two legs below) and drops
 * the stitch-to-stitch jitter of a bumpy surface, so the round stays readable.
 */
export function smoothDemand(x: number[]): number[] {
  const n = x.length
  const th = x.map((_, i) => (2 * Math.PI * (i + 0.5)) / n)
  const avg = x.reduce((a, b) => a + b, 0) / n
  const wave = (h: number) => {
    let c = 0
    let s = 0
    x.forEach((v, i) => {
      c += (2 / n) * v * Math.cos(h * th[i])
      s += (2 / n) * v * Math.sin(h * th[i])
    })
    return [c, s]
  }
  const waves = [1, 2, 3].filter((h) => 2 * h < n).map((h) => [h, ...wave(h)])
  return th.map((t) => waves.reduce((sum, [h, c, s]) => sum + c * Math.cos(h * t) + s * Math.sin(h * t), avg))
}

/** Rounds smaller than this are always spread evenly (too few stitches to shape, and their rings are rough). */
const MIN_SHAPED = 18

/** The classic evenly spread round (same as stitches.ts writes it). */
export function evenOps(prev: number, next: number): Op[] {
  if (next === prev) return new Array(prev).fill('sc')
  const change: Op = next > prev ? 'inc' : 'dec'
  const k = Math.abs(next - prev)
  const used = change === 'inc' ? 1 : 2
  const small = Math.floor(prev / k)
  const big = prev % k
  const ops: Op[] = []
  // Same group order as roundBody: the small groups first, then the big ones.
  for (let g = 0; g < k; g++) {
    const size = g < k - big ? small : small + 1
    for (let i = 0; i < size - used; i++) ops.push('sc')
    ops.push(change)
  }
  return ops
}

/**
 * How far (in incs or decs) following the demand would move them from the
 * even spread: the biggest gap, going round, between "how many so far" each way.
 */
export function shapeShift(dem: number[], count: number, op: 'inc' | 'dec'): number {
  if (count === 0) return 0
  const n = dem.length
  const w = dem.map((x) => Math.max(0, op === 'inc' ? x - 1 : 1 - x) + 1e-3)
  const sum = w.reduce((a, b) => a + b, 0)
  let acc = 0
  let worst = 0
  w.forEach((x, i) => {
    acc += (x / sum) * count
    worst = Math.max(worst, Math.abs(acc - ((i + 1) / n) * count))
  })
  return worst
}

/**
 * Where to put `incs` increases and `decs` decreases given each stitch's
 * demand: in proportion to how much extra (or too little) room there is.
 * Think of the round's "extra room" added up from the seam; the j-th inc
 * goes where that total passes j + ½ (the same for decs and "too little
 * room"). One landing on a stitch that's already used moves to the nearest
 * free stitch. Decs go first, since they need two free stitches side by side.
 */
export function shapedOps(dem: number[], prev: number, incs: number, decs: number): Op[] {
  const taken = new Uint8Array(prev)
  const kind: (Op | null)[] = new Array(prev).fill(null)
  const place = (count: number, op: Op) => {
    if (count === 0) return true
    const span = op === 'dec' ? 2 : 1
    // A stitch that has to hold 1.5 stitches above it needs half an inc; one
    // that holds 0.5 needs half a dec. (Plus a little everywhere, so they can
    // still go anywhere if they have to.)
    const raw = dem.map((x) => Math.max(0, op === 'inc' ? x - 1 : 1 - x) + 1e-3)
    const sum = raw.reduce((a, b) => a + b, 0)
    const free = (i: number) => i >= 0 && i + span <= prev && !taken[i] && (span === 1 || !taken[i + 1])
    let acc = 0
    let j = 0
    for (let i = 0; i < prev && j < count; i++) {
      acc += (raw[i] / sum) * count
      while (j < count && acc >= j + 0.5) {
        let at = -1
        for (let r = 0; r < prev && at < 0; r++) {
          if (free(i - r)) at = i - r
          else if (free(i + r)) at = i + r
        }
        if (at < 0) return false
        kind[at] = op
        for (let q = 0; q < span; q++) taken[at + q] = 1
        j++
      }
    }
    return j === count
  }
  if (!place(decs, 'dec') || !place(incs, 'inc')) return evenOps(prev, prev + incs - decs)
  const ops: Op[] = []
  for (let i = 0; i < prev; i++) {
    const k = kind[i]
    if (k === 'dec') i++
    ops.push(k ?? 'sc')
  }
  return ops
}

/** Stitches made by a list of ops. */
export const stitchesMade = (ops: Op[]) => ops.reduce((n, x) => n + (x === 'inc' ? 2 : 1), 0)
/** Stitches of the previous round used by a list of ops. */
export const stitchesUsed = (ops: Op[]) => ops.reduce((n, x) => n + (x === 'dec' ? 2 : 1), 0)

/**
 * Written instructions for a shaped round, e.g. "sc 5, inc x3, sc 10".
 * Repeats are grouped the way patterns write them: "(sc 5, inc) x2".
 */
export function opsText(ops: Op[]): string {
  if (ops.every((o) => o === 'sc')) return 'sc around'
  const runs: [Op, number][] = []
  for (const o of ops) {
    const last = runs[runs.length - 1]
    if (last && last[0] === o) last[1]++
    else runs.push([o, 1])
  }
  const run = ([o, n]: [Op, number]) => (o === 'sc' ? (n === 1 ? 'sc' : `sc ${n}`) : n === 1 ? o : `${o} x${n}`)
  const parts: string[] = []
  for (let i = 0; i < runs.length; ) {
    // "sc N, inc" repeated: "(sc N, inc) xK".
    let k = 0
    const [o, n] = runs[i]
    while (o === 'sc' && i + 2 * k + 1 < runs.length) {
      const [s2, n2] = runs[i + 2 * k]
      const [c, m] = runs[i + 2 * k + 1]
      if (s2 !== 'sc' || n2 !== n || c !== runs[i + 1][0] || m !== 1) break
      k++
    }
    if (k >= 2) {
      parts.push(`(${run(runs[i])}, ${runs[i + 1][0]}) x${k}`)
      i += 2 * k
    } else {
      parts.push(run(runs[i]))
      i++
    }
  }
  return parts.join(', ')
}

/**
 * The chart of a whole piece: every round's ops and text. `rings[k]` is the
 * ring of round k (null or missing where unknown, e.g. the closing rounds;
 * those are spread evenly).
 */
export function chartRounds(counts: number[], rings: (Ring | null)[], stitchWidth: number, rowHeight = Infinity): ChartRound[] {
  return counts.map((count, k) => {
    const length = rings[k]?.length ?? count * stitchWidth
    if (k === 0) return { count, ops: new Array(count).fill('sc'), shaped: false, text: `${count} sc in magic ring`, length }
    const prev = counts[k - 1]
    const a = rings[k - 1]
    const b = rings[k]
    let ops: Op[] | null = null
    const dem = a && b && a.closed && b.closed && prev >= MIN_SHAPED ? demand(a, b, prev, count, rowHeight * WIDEST_GAP) : null
    if (dem) {
      const sm = smoothDemand(dem)
      const incs = Math.max(0, count - prev)
      const decs = Math.max(0, prev - count)
      // Follow the shape only if that moves at least one inc/dec from the even spread.
      if (Math.max(shapeShift(sm, incs, 'inc'), shapeShift(sm, decs, 'dec')) >= MOVES) ops = shapedOps(sm, prev, incs, decs)
      // Where one side grows while the other shrinks (a round over a lopsided
      // part of the piece), the count alone can't say so: the stitches would
      // pile up on one side and lean over. Then add inc/dec pairs, incs where
      // it grows and decs where it shrinks: the fewest that keep every stitch
      // within half a stitch of its place, or else the best trade of lean
      // against extra pairs.
      let best = { ops, cost: maxLean(ops ?? evenOps(prev, count), sm) }
      for (let p = 1; p <= MAX_PAIRS && incs + p + 2 * (decs + p) <= prev; p++) {
        if (best.cost <= LEAN_OK) break
        const more = shapedOps(sm, prev, incs + p, decs + p)
        const lean = maxLean(more, sm)
        const cost = lean <= LEAN_OK ? lean : lean + PAIR_COST * p
        if (cost < best.cost) best = { ops: more, cost }
      }
      ops = best.ops
    }
    if (ops) return { count, ops, shaped: true, text: opsText(ops), length }
    return { count, ops: evenOps(prev, count), shaped: false, text: roundBody(prev, count), length }
  })
}

/**
 * The written rounds of a chart, with runs of plain "sc around" rounds merged
 * ("Rnd 7-9: sc around (36)") as stitches.ts does.
 */
export function chartPattern(chart: ChartRound[]): PatternRound[] {
  const rounds: PatternRound[] = []
  chart.forEach((r, i) => {
    const last = rounds[rounds.length - 1]
    if (last && r.text === 'sc around' && last.text === 'sc around' && last.count === r.count) last.to = i + 1
    else rounds.push({ from: i + 1, to: i + 1, count: r.count, text: r.text })
  })
  return rounds
}

// ---------------------------------------------------------------------------
// Small vector helpers.

function cross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function dot(a: number[], b: number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
function dist(a: number[], b: number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}
function lowerBound(a: number[], x: number): number {
  let l = 0
  let h = a.length
  while (l < h) {
    const m = (l + h) >> 1
    if (a[m] < x) l = m + 1
    else h = m
  }
  return l
}
function upperBound(a: number[], x: number): number {
  let l = 0
  let h = a.length
  while (l < h) {
    const m = (l + h) >> 1
    if (a[m] <= x) l = m + 1
    else h = m
  }
  return l
}
