// Where the rounds go on a piece, without them ever splitting in two.
//
// The first idea was "a round is every point the same walking distance from
// the magic ring" (geodesic.ts). On a smooth ball that's right. But on a
// lumpy piece (a bunny's body with a hump on its back) the walking distance
// has bumps of its own: a hump's top is farther than everything around it.
// The points at one distance then form several separate loops (one round the
// neck, a little one round the hump). A crochet round can't do that: it's one
// strand going round once. Measuring added up both loops, while the 3D view
// could only put the stitches on one of them, so the other was left as a hole.
//
// The fix: walking distance is kept wherever it works (from the magic ring
// out to just before the first round that would split, and, on a closed
// piece, the same from the far end), since it makes true circles. In
// between, think of heat flowing in from the first of those circles and out
// at the other (or the open edge of a piece that's sewn on). Once it
// settles, the temperature has no hot or cold spots in the middle, only at
// the two ends (a "harmonic" field), so every temperature is one single loop
// round the piece. The temperatures are then renamed to distances along the
// fabric, so rounds still sit one row height apart.
//
// (Why not heat flowing from the magic ring itself? Heat from one point to
// another spreads in circles pushed away from the far end, the way field
// lines bunch between two charges, so every round came out lopsided:
// a centimeter from the magic ring on one side, two on the other.)

import { fakeAt, nearestFraction, pointAt, type Ring } from './chart'
import { geodesic, type Topology } from './geodesic'

/** Bins used to turn temperatures into distances. */
const BINS = 256

/**
 * A distance-like value on every point of the piece, for where the rounds
 * go: 0 at `start` (the magic ring), growing to the piece's length at `end`,
 * and with every level one single loop. Unreachable points get Infinity.
 * `walk` is the walking distance from `start`, if already worked out.
 * Points from `real` on are the filled-in holes where other pieces are sewn
 * on: not real fabric, so they don't count when looking for splits.
 */
export function roundField(topo: Topology, start: number, end: number[], walk?: Float64Array, real = topo.vertexCount): Float64Array {
  const n = topo.vertexCount
  const d = walk ?? geodesic(topo, [start])
  const ends = end.filter((v) => v !== start && Number.isFinite(d[v]))
  if (ends.length === 0) return d
  // Walking distance works until a round would split. If none ever does, use it all the way.
  let maxD = 0
  for (const x of d) if (Number.isFinite(x)) maxD = Math.max(maxD, x)
  const R = safeRadius(topo, d, maxD, real)
  if (R >= maxD) return d
  const zero: number[] = []
  for (let v = 0; v < n; v++) if (d[v] <= R) zero.push(v)
  // A closed piece ends at a point: walking distance from there too, as far as it works
  // (and not into the circles round the magic ring).
  let dEnd: Float64Array | null = null
  let Re = 0
  let one = ends
  if (ends.length === 1) {
    dEnd = geodesic(topo, ends)
    let maxE = 0
    for (const x of dEnd) if (Number.isFinite(x)) maxE = Math.max(maxE, x)
    Re = safeRadius(topo, dEnd, maxE, real)
    for (const v of zero) Re = Math.min(Re, 0.9 * dEnd[v])
    one = []
    for (let v = 0; v < n; v++) if (dEnd[v] <= Re) one.push(v)
    if (one.length === 0) one = ends
  }
  const u = harmonic(topo, zero, one, d)

  // How far apart neighboring temperatures are on the fabric. Inside each
  // triangle the temperature changes at a steady rate (its slope), so two
  // temperatures dT apart are dT ÷ slope apart there. Averaged along the ring
  // (weighted by how much of the ring is in each triangle), that's how wide
  // the strip between them is. Adding the widths up turns a temperature into
  // a distance along the fabric (always growing, so rounds never bunch up).
  const sumLen = new Float64Array(BINS)
  const sumGap = new Float64Array(BINS)
  const { index, positions: p } = topo
  const pt = [0, 0, 0, 0, 0, 0]
  for (let t = 0; t < index.length; t += 3) {
    const v = [index[t], index[t + 1], index[t + 2]]
    if (!v.every((q) => Number.isFinite(d[q]))) continue
    const uv = [u[v[0]], u[v[1]], u[v[2]]]
    const slope = gradientSize(p, v, uv)
    if (!(slope > 1e-12)) continue
    const lo = Math.min(...uv), hi = Math.max(...uv)
    for (let k = Math.max(0, Math.ceil(lo * BINS - 0.5)); k < BINS && (k + 0.5) / BINS < hi; k++) {
      const L = (k + 0.5) / BINS
      let m = 0
      for (let e = 0; e < 3 && m < 6; e++) {
        const a = e, b = (e + 1) % 3
        if ((uv[a] <= L && uv[b] > L) || (uv[b] <= L && uv[a] > L)) {
          const f = (L - uv[a]) / (uv[b] - uv[a])
          for (let j = 0; j < 3; j++) pt[m + j] = p[v[a] * 3 + j] + f * (p[v[b] * 3 + j] - p[v[a] * 3 + j])
          m += 3
        }
      }
      if (m !== 6) continue
      const len = Math.hypot(pt[0] - pt[3], pt[1] - pt[4], pt[2] - pt[5])
      sumLen[k] += len
      sumGap[k] += len / slope
    }
  }
  const us: number[] = [0]
  const gs: number[] = [0]
  for (let k = 0; k < BINS; k++) {
    // Strip k runs from temperature k/BINS to (k+1)/BINS; its middle ring gives its width.
    const width = sumLen[k] > 0 ? sumGap[k] / sumLen[k] / BINS : 0
    us.push((k + 1) / BINS)
    gs.push(gs[gs.length - 1] + Math.max(width, 1e-12))
  }

  // Walking distance near the magic ring, then the renamed temperatures, then
  // (closed pieces) walking distance back from the far end.
  const G = gs[gs.length - 1]
  const out = new Float64Array(n)
  for (let v = 0; v < n; v++) {
    if (!Number.isFinite(d[v])) {
      out[v] = Infinity
      continue
    }
    if (d[v] <= R) {
      out[v] = d[v]
      continue
    }
    if (dEnd && dEnd[v] <= Re) {
      out[v] = R + G + (Re - dEnd[v])
      continue
    }
    const x = u[v]
    let i = 1
    while (i < us.length - 1 && us[i] < x) i++
    const f = us[i] > us[i - 1] ? (x - us[i - 1]) / (us[i] - us[i - 1]) : 0
    out[v] = R + gs[i - 1] + Math.max(0, Math.min(1, f)) * (gs[i] - gs[i - 1])
  }
  return out
}

/** Levels checked when looking for the first split. */
const SPLIT_STEPS = 150
/** A loop shorter than this share of its level's whole length is a speck, not a split. */
const SPECK = 0.05

/**
 * How far `d` can go from its source before the points at one distance
 * would form more than one loop (just short of the first split), or `max`
 * if it never splits. Points from `real` on are ignored (see roundField).
 */
export function safeRadius(topo: Topology, d: ArrayLike<number>, max: number, real = topo.vertexCount): number {
  const step = max / SPLIT_STEPS
  for (let k = 1; k < SPLIT_STEPS; k++) {
    if (loopsAt(topo, d, k * step, real) > 1) return Math.max(0, (k - 1) * step)
  }
  return max
}

/**
 * How many separate loops (not counting specks) the points where `d` =
 * `level` make, on the real fabric (triangles touching points from `real`
 * on, the filled-in holes, are left out).
 */
export function loopsAt(topo: Topology, d: ArrayLike<number>, level: number, real = topo.vertexCount): number {
  const { index, positions: p, vertexCount: n } = topo
  const parent = new Map<number, number>()
  const length = new Map<number, number>()
  const find = (x: number): number => {
    let r = x
    while (parent.get(r)! !== r) r = parent.get(r)!
    while (parent.get(x)! !== r) {
      const nx = parent.get(x)!
      parent.set(x, r)
      x = nx
    }
    return r
  }
  let total = 0
  for (let t = 0; t < index.length; t += 3) {
    if (index[t] >= real || index[t + 1] >= real || index[t + 2] >= real) continue
    const keys: number[] = []
    const pts: number[][] = []
    for (let k = 0; k < 3; k++) {
      const a = index[t + k], b = index[t + ((k + 1) % 3)]
      const da = d[a], db = d[b]
      if (!Number.isFinite(da) || !Number.isFinite(db)) continue
      if ((da <= level && db > level) || (db <= level && da > level)) {
        keys.push(a < b ? a * n + b : b * n + a)
        const f = (level - da) / (db - da)
        pts.push([0, 1, 2].map((j) => p[a * 3 + j] + f * (p[b * 3 + j] - p[a * 3 + j])))
      }
    }
    if (keys.length !== 2) continue
    const len = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1], pts[0][2] - pts[1][2])
    total += len
    for (const k of keys) if (!parent.has(k)) {
      parent.set(k, k)
      length.set(k, 0)
    }
    const a = find(keys[0]), b = find(keys[1])
    if (a !== b) {
      parent.set(a, b)
      length.set(b, length.get(b)! + length.get(a)!)
    }
    length.set(b, length.get(b)! + len)
  }
  let loops = 0
  for (const [k, v] of parent) if (v === k && length.get(k)! >= SPECK * total) loops++
  return loops
}

/**
 * The settled temperature: 0 at `zero`, 1 at `one`, and everywhere else the
 * weighted average of its neighbors. The weights are the usual cotangent ones
 * (so it follows the shape, not the triangle sizes) but kept positive, which
 * is what guarantees no hot or cold spots in the middle. Points that can't be
 * reached (`d` is Infinity) are left at 0.
 */
export function harmonic(topo: Topology, zero: number[], one: number[], d: ArrayLike<number>): Float64Array {
  const n = topo.vertexCount
  const { adjStart, adjVert, index, positions: p } = topo
  // Cotangent weight per edge, stored next to the adjacency lists.
  const w = new Float64Array(adjVert.length)
  const slot = (a: number, b: number) => {
    for (let i = adjStart[a]; i < adjStart[a + 1]; i++) if (adjVert[i] === b) return i
    return -1
  }
  for (let t = 0; t < index.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const o = index[t + k], a = index[t + ((k + 1) % 3)], b = index[t + ((k + 2) % 3)]
      // The angle at o is opposite the edge a–b.
      const ax = p[a * 3] - p[o * 3], ay = p[a * 3 + 1] - p[o * 3 + 1], az = p[a * 3 + 2] - p[o * 3 + 2]
      const bx = p[b * 3] - p[o * 3], by = p[b * 3 + 1] - p[o * 3 + 1], bz = p[b * 3 + 2] - p[o * 3 + 2]
      const dot = ax * bx + ay * by + az * bz
      const cr = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx)
      if (cr < 1e-15) continue
      const c = (0.5 * dot) / cr
      const i = slot(a, b), j = slot(b, a)
      if (i >= 0) w[i] += c
      if (j >= 0) w[j] += c
    }
  }
  let mean = 0
  for (let i = 0; i < w.length; i++) mean += Math.abs(w[i]) / w.length
  const floor = 1e-3 * (mean || 1)
  for (let i = 0; i < w.length; i++) w[i] = Math.max(w[i], floor)

  // Fixed points: the two ends, and anything unreachable.
  const u = new Float64Array(n)
  const fixed = new Uint8Array(n)
  for (let v = 0; v < n; v++) if (!Number.isFinite(d[v])) fixed[v] = 1
  for (const v of zero) fixed[v] = 1
  for (const v of one) {
    fixed[v] = 1
    u[v] = 1
  }
  // Solve with conjugate gradients (the free points only), Jacobi-preconditioned.
  const diag = new Float64Array(n)
  for (let v = 0; v < n; v++) for (let i = adjStart[v]; i < adjStart[v + 1]; i++) diag[v] += w[i]
  const Ax = (x: Float64Array, out: Float64Array) => {
    for (let v = 0; v < n; v++) {
      if (fixed[v]) {
        out[v] = 0
        continue
      }
      let s = diag[v] * x[v]
      for (let i = adjStart[v]; i < adjStart[v + 1]; i++) {
        const q = adjVert[i]
        if (!fixed[q]) s -= w[i] * x[q]
      }
      out[v] = s
    }
  }
  // Right-hand side: the pull of the fixed neighbors.
  const r = new Float64Array(n)
  for (let v = 0; v < n; v++) {
    if (fixed[v]) continue
    let s = 0
    for (let i = adjStart[v]; i < adjStart[v + 1]; i++) if (fixed[adjVert[i]]) s += w[i] * u[adjVert[i]]
    r[v] = s
  }
  // Start from the fixed values' simple guess (0), so x = free part of u.
  const x = new Float64Array(n)
  const z = new Float64Array(n)
  const pdir = new Float64Array(n)
  const Ap = new Float64Array(n)
  for (let v = 0; v < n; v++) z[v] = fixed[v] || diag[v] === 0 ? 0 : r[v] / diag[v]
  pdir.set(z)
  let rz = 0
  for (let v = 0; v < n; v++) rz += r[v] * z[v]
  let r0 = 0
  for (let v = 0; v < n; v++) r0 += r[v] * r[v]
  const tol = 1e-20 * Math.max(r0, 1e-30)
  for (let it = 0; it < 4 * n + 100 && rz > 0; it++) {
    Ax(pdir, Ap)
    let pAp = 0
    for (let v = 0; v < n; v++) pAp += pdir[v] * Ap[v]
    if (pAp <= 0) break
    const alpha = rz / pAp
    let rr = 0
    for (let v = 0; v < n; v++) {
      x[v] += alpha * pdir[v]
      r[v] -= alpha * Ap[v]
      rr += r[v] * r[v]
    }
    if (rr < tol) break
    let rzNew = 0
    for (let v = 0; v < n; v++) {
      z[v] = fixed[v] || diag[v] === 0 ? 0 : r[v] / diag[v]
      rzNew += r[v] * z[v]
    }
    const beta = rzNew / rz
    rz = rzNew
    for (let v = 0; v < n; v++) pdir[v] = z[v] + beta * pdir[v]
  }
  for (let v = 0; v < n; v++) if (!fixed[v]) u[v] = Math.max(0, Math.min(1, x[v]))
  return u
}

/** How steeply `u` changes across the triangle `v` (the size of its gradient). */
export function gradientSize(p: ArrayLike<number>, v: number[], u: number[]): number {
  const P = (i: number) => [p[v[i] * 3], p[v[i] * 3 + 1], p[v[i] * 3 + 2]]
  const a = P(0), b = P(1), c = P(2)
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  // In the triangle's own 2D frame: x along e1, y across.
  const l1 = Math.hypot(e1[0], e1[1], e1[2])
  if (l1 < 1e-15) return 0
  const x2 = (e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]) / l1
  const y2 = Math.sqrt(Math.max(0, e2[0] ** 2 + e2[1] ** 2 + e2[2] ** 2 - x2 * x2))
  if (y2 < 1e-15) return 0
  // u = u0 + gx·x + gy·y through the three corners.
  const gx = (u[1] - u[0]) / l1
  const gy = (u[2] - u[0] - gx * x2) / y2
  return Math.hypot(gx, gy)
}

/** Rounds never go more than this many row heights apart on average (taller than that needs too much fixing). */
const MAX_STEP = 3
/** Smooth the gaps over this many stitches each side (as heights in finish.ts are). */
const GAP_SMOOTH = 2

/**
 * The levels of `f` (see roundField) where the rounds go, from the magic ring
 * to `total`. `ringAt(L)` traces the ring at level L.
 *
 * `f` is a distance along the fabric on AVERAGE round each ring, but rings
 * can be closer together on one side (a belly) than the other (a curved
 * back). A single crochet is a fixed height, so each round is placed so the
 * tightest part of the gap to the round before is exactly one row: plain sc
 * there, taller stitches elsewhere (finish.ts).
 */
export function roundLevels(total: number, rowHeight: number, stitchWidth: number, ringAt: (L: number) => Ring | null): number[] {
  if (!(total > 0)) return [total]
  let L = Math.min(rowHeight, total)
  const levels = [L]
  let prev = ringAt(L)
  for (let guard = 0; guard < 1000 && L < total; guard++) {
    let step = rowHeight
    // Try one row on, see how close the new ring gets to the last one, and move it so that's one row. Twice, to settle.
    for (let it = 0; it < 2; it++) {
      if (L + step >= total || !prev) break
      const next = ringAt(L + step)
      if (!next) break
      const tight = tightestGap(prev, next, stitchWidth)
      if (!(tight > 1e-9)) break
      step = Math.min(MAX_STEP * rowHeight, Math.max(rowHeight, step * (rowHeight / tight)))
    }
    // Close to the end, stop at the end instead of leaving a sliver.
    L = total - (L + step) < 0.5 * step ? total : L + step
    levels.push(L)
    prev = L < total ? ringAt(L) : null
  }
  return levels
}

/** How close `next` comes to `prev` along most of it: gaps measured every stitch, smoothed over a few. */
function tightestGap(prev: Ring, next: Ring, stitchWidth: number): number {
  let m = Math.max(12, Math.round(next.length / stitchWidth))
  const dist = { d: 0 }
  const gaps: number[] = []
  for (let i = 0; i < m; i++) {
    const u = (i + 0.5) / m
    nearestFraction(prev, pointAt(next, u), dist)
    // Over a filled-in hole (where a piece is sewn on) it's not real fabric: leave it out.
    gaps.push(fakeAt(next, u) || dist.d === 0 ? NaN : dist.d)
  }
  const smoothed: number[] = []
  for (let i = 0; i < m; i++) {
    if (Number.isNaN(gaps[i])) continue
    let s = 0
    let c = 0
    for (let k = -GAP_SMOOTH; k <= GAP_SMOOTH; k++) {
      const g = gaps[(((i + k) % m) + m) % m]
      if (Number.isNaN(g)) continue
      s += g
      c++
    }
    smoothed.push(s / c)
  }
  if (smoothed.length === 0) return NaN
  m = smoothed.length
  // Not the very tightest spot: a pinch (at the edge of a hole where a piece
  // is sewn on) would set the spacing for the whole round. The tight end of
  // the ring as a whole.
  smoothed.sort((a, b) => a - b)
  return smoothed[Math.floor(TIGHT_SHARE * (m - 1))]
}

/** The share of the ring allowed to be tighter than one sc row (a little gathering there is fine). */
const TIGHT_SHARE = 0.15
