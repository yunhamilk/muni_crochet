// Split a one-piece 3D model into the pieces a crocheter makes separately
// (body, head, ears, arms, legs) by finding where they meet: the crease where
// an ear joins the head, the dip of a neck. These are the "pinch points".
//
// A piece is described by a CUT: a tip point on the piece plus a distance.
// Imagine a ripple spreading over the surface from the tip; the piece is
// everything the ripple covers before it reaches the crease at that distance.
// (Distances are measured along the surface, see geodesic.ts.)
//
// The app suggests cuts automatically (suggestCuts), and the user can add a
// cut by clicking a point (cutAt), make a piece bigger or smaller (resizeCut:
// it moves to the next crease out or in, e.g. wrist ↔ shoulder), or remove
// it. partsFromCuts turns the list of cuts into the pieces.
//
// How suggestions are found:
// 1. Pick a start point in the middle of the toy and spread a ripple from it.
// 2. Follow the ripple's rings outward. Where one ring splits into two,
//    something branches off (an arm, a leg, an ear). Where a ring gets narrow
//    and then wide again, that's a neck.
// 3. Those first cuts are slanted (the ripple reaches a part from one side),
//    so each is redone from the part's own tip and moved onto the strongest
//    crease nearby. Branches with no crease (a round tummy) are left alone.
// None of this depends on which way is up, so arms pointing sideways are
// found just like legs pointing down.

import { buildTopology, geodesic, type Topology } from './geodesic'
import { bounds } from './meshPrep'
import type { MeshData } from './slice'

/** One crochet piece: everything within `distance` of `tip` (along the surface), up to the crease there. */
export interface Cut {
  /** A point on the piece (its far end, where the magic ring goes, works best). */
  tip: number
  /** Surface distance from the tip to the crease where the piece is sewn on. */
  distance: number
  /** Radius of the ring at the crease (sets how far the cut may snap onto the crease line). */
  radius: number
}

/** Everything needed to work with one model's parts, computed once per model. */
export interface PartModel {
  /** The (simplified) mesh everything refers to. */
  mesh: MeshData
  topo: Topology
  bends: Bends
  /** Ring spacing used when looking for creases. */
  step: number
  size: number
  faceArea: Float64Array
  totalArea: number
  /** Surface distances from each tip used so far (they're reused a lot). */
  distCache: Map<number, Float64Array>
}

export interface Part {
  id: number
  /** The part it gets sewn onto (-1 for the main body). */
  parent: number
  area: number
  /** Index into the cuts list, or -1 for the main body (everything not cut off). */
  cut: number
}

export interface PartGrouping {
  /** Part 0 is the main body; the others follow the order of the cuts. */
  parts: Part[]
  /** Part id of every triangle. */
  faceParts: Int32Array
}

/** Ring distance steps across the model (more = finer, slower). */
const LEVELS_PER_SIZE = 150
/** A ring "clearly bigger" than its sibling carries the current branch on. */
const DOMINANT = 1.5
/** A neck must be narrower than this fraction of the wider stretch on BOTH sides. */
const PINCH = 0.75
/** A neck needs at least this much (fraction of model size) on each side to count. */
const PINCH_SIDE = 0.04
/** How strongly a ring must crease inward (bend × radius) to be where a part meets its parent. */
const CREASE = -0.3
/** Stop looking for the crease once rings get this much wider than the part itself. */
const SPREAD = 2.5
/** A cut may move into the parent by at most this times the part's length... */
const EXTEND = 2
/** ...but always by at least this fraction of the model's size. */
const MIN_EXTEND = 0.1
/** A point is on a crease (for snapping the cut) when its sharpest inward bend × radius is below this. */
const SNAP = -0.6
/** A part shorter than this times its cut radius is just a bump. */
const BUMP = 0.5
/** A piece sticking out less than this times its cut radius... */
const SHALLOW = 2
/** ...joined on by a ring more than this fraction of the way round the toy, is a slice of the body, not a part. */
const WIDE_JOIN = 0.4
/** Parts smaller than this fraction of the total area are too small to crochet. */
const TINY_AREA = 0.005
/** A piece must bulge at least this much (see bulge), or it's just a patch of the body. */
const FLAT = 1.9
/** ...and one joined on by a wide ring (this share of the toy's size) must bulge more. */
const WIDE = 0.1
const FLAT_WIDE = 2.2
/** A limb the first look missed must bulge this much, and be this many times as long as the radius it's joined on by. */
const LIMB = 3.2
const LONG = 2.2
/** How many places to look for missed limbs. */
const MISSED_TRIES = 8
/** No piece can be more than this fraction of the whole toy. */
const MAX_PIECE_AREA = 0.5

/** Get a model ready for finding parts. `mesh` should be welded (one connected surface). */
export function preparePartModel(mesh: MeshData): PartModel {
  const topo = buildTopology(mesh)
  const [min, max] = bounds(mesh)
  const size = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1
  const faceArea = new Float64Array(topo.index.length / 3)
  for (let t = 0; t < faceArea.length; t++)
    faceArea[t] = triArea(topo.positions, topo.index[t * 3], topo.index[t * 3 + 1], topo.index[t * 3 + 2])
  return {
    mesh: { positions: topo.positions, index: topo.index },
    topo,
    bends: edgeBends(topo),
    step: size / LEVELS_PER_SIZE,
    size,
    faceArea,
    totalArea: faceArea.reduce((a, b) => a + b, 0) || 1,
    distCache: new Map(),
  }
}

/** Surface distance from `tip` to every point (cached). */
function distFrom(pm: PartModel, tip: number): Float64Array {
  let d = pm.distCache.get(tip)
  if (!d) {
    d = geodesic(pm.topo, [tip])
    pm.distCache.set(tip, d)
  }
  return d
}

// ---------------------------------------------------------------------------
// Turning cuts into parts.

/**
 * The pieces for a list of cuts. Bigger pieces are cut first, so a smaller
 * piece inside a bigger one (an ear on a head) is carved out of it, and is
 * sewn onto it. Whatever no cut takes is the main body (part 0).
 */
export function partsFromCuts(pm: PartModel, cuts: Cut[]): PartGrouping {
  const n = pm.topo.vertexCount
  const regions = cuts.map((c) => regionFrom(pm, c.tip, distFrom(pm, c.tip), c.distance, c.radius, null))
  const sizes = regions.map((r) => r.reduce((a, b) => a + b, 0))
  const order = cuts.map((_, i) => i).sort((a, b) => sizes[b] - sizes[a])
  const vertPart = new Int32Array(n) // 0 = main body; cut i is part i + 1
  for (const i of order) for (let v = 0; v < n; v++) if (regions[i][v]) vertPart[v] = i + 1

  const idx = pm.topo.index
  const faceParts = new Int32Array(idx.length / 3)
  const parts: Part[] = [{ id: 0, parent: -1, area: 0, cut: -1 }, ...cuts.map((_, i) => ({ id: i + 1, parent: 0, area: 0, cut: i }))]
  for (let t = 0; t < faceParts.length; t++) {
    const a = vertPart[idx[t * 3]], b = vertPart[idx[t * 3 + 1]], c = vertPart[idx[t * 3 + 2]]
    const p = b === c ? b : a
    faceParts[t] = p
    parts[p].area += pm.faceArea[t]
  }
  // Each piece is sewn onto the piece it touches most that was cut before it
  // (a bigger one), or onto the main body.
  const rank = new Int32Array(parts.length).fill(-1)
  order.forEach((i, r) => (rank[i + 1] = r))
  const touching = parts.map(() => new Map<number, number>())
  for (let v = 0; v < n; v++)
    for (let k = pm.topo.adjStart[v]; k < pm.topo.adjStart[v + 1]; k++) {
      const p = vertPart[v], q = vertPart[pm.topo.adjVert[k]]
      if (p !== q) touching[p].set(q, (touching[p].get(q) ?? 0) + 1)
    }
  for (const part of parts.slice(1)) {
    let best = 0
    let bestCount = 0
    for (const [q, count] of touching[part.id])
      if ((q === 0 || rank[q] < rank[part.id]) && count > bestCount) {
        best = q
        bestCount = count
      }
    part.parent = best
  }
  return { parts, faceParts }
}

/**
 * The points of one piece: everything closer to the tip than `distance`,
 * connected to it. Near the cut it snaps onto the crease itself: it grows
 * outward and stops at points where the surface folds inward. (A ring around
 * a tip that's a little off-center would come out slanted; the crease line
 * doesn't.) `allowed` limits which points it may use (null = all).
 */
function regionFrom(pm: PartModel, tip: number, g: Float64Array, distance: number, radius: number, allowed: Uint8Array | null): Uint8Array {
  const { topo, bends } = pm
  const n = topo.vertexCount
  const ok = (v: number) => !allowed || allowed[v] === 1
  const band = Math.min(0.35 * radius, 0.5 * distance)
  const creased = (v: number) => bends.vertMin[v] * radius < SNAP
  const inPart = new Uint8Array(n)
  const queue = [tip]
  inPart[tip] = 1
  while (queue.length) {
    const v = queue.pop()!
    for (let i = topo.adjStart[v]; i < topo.adjStart[v + 1]; i++) {
      const u = topo.adjVert[i]
      if (inPart[u] || !ok(u)) continue
      if (g[u] < distance - band || (g[u] < distance + band && !creased(u))) {
        inPart[u] = 1
        queue.push(u)
      }
    }
  }
  // Fill holes: bumpy spots inside the piece that looked like creases.
  // Anything the outside can't reach without crossing the piece belongs to it.
  const outside = new Uint8Array(n)
  const out: number[] = []
  for (let v = 0; v < n; v++) if (!inPart[v] && (!ok(v) || g[v] >= distance + band)) (outside[v] = 1), out.push(v)
  while (out.length) {
    const v = out.pop()!
    for (let i = topo.adjStart[v]; i < topo.adjStart[v + 1]; i++) {
      const u = topo.adjVert[i]
      if (!outside[u] && !inPart[u]) (outside[u] = 1), out.push(u)
    }
  }
  for (let v = 0; v < n; v++) if (!outside[v] && ok(v)) inPart[v] = 1
  // Tidy the edge: near the cut, each point goes with most of its neighbors.
  for (let pass = 0; pass < 2; pass++)
    for (let v = 0; v < n; v++) {
      if (!ok(v) || g[v] < distance - band || g[v] >= distance + band) continue
      let inside = 0
      const count = topo.adjStart[v + 1] - topo.adjStart[v]
      for (let i = topo.adjStart[v]; i < topo.adjStart[v + 1]; i++) inside += inPart[topo.adjVert[i]]
      if (inside * 2 > count) inPart[v] = 1
      else if (inside * 2 < count) inPart[v] = 0
    }
  return inPart
}

// ---------------------------------------------------------------------------
// Finding creases from a tip.

interface Profile {
  /** Distances from the tip at which rings were measured. */
  levels: number[]
  /** Ring length at each level. */
  lens: number[]
  /** How strongly the surface creases inward at each ring (bend × radius; negative = crease). */
  crease: number[]
}

/**
 * Measure rings at even distances from the tip, up to `maxDistance`: how long
 * each ring is, and how much the surface bends inward across it.
 */
function ringProfile(pm: PartModel, g: Float64Array, allowed: Uint8Array | null, maxDistance: number): Profile {
  const { topo, bends, step: w } = pm
  const ok = (v: number) => !allowed || allowed[v] === 1
  const levels: number[] = []
  for (let x = w; x < maxDistance; x += w) levels.push(x)
  const lens = levels.map(() => 0)
  const idx = topo.index
  const p = topo.positions
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]]
    if (!ok(v[0]) || !ok(v[1]) || !ok(v[2])) continue
    const dv = v.map((x) => g[x])
    const lo = Math.min(...dv), hi = Math.max(...dv)
    if (!Number.isFinite(hi)) continue
    for (let i = Math.max(0, Math.ceil(lo / w) - 1); i < levels.length && levels[i] < hi; i++) {
      if (levels[i] < lo) continue
      const L = levels[i]
      const pts: number[] = []
      for (let k = 0; k < 3; k++) {
        const a = k, b = (k + 1) % 3
        if ((dv[a] <= L && dv[b] > L) || (dv[b] <= L && dv[a] > L)) {
          const fr = (L - dv[a]) / (dv[b] - dv[a])
          for (let j = 0; j < 3; j++) pts.push(p[v[a] * 3 + j] + fr * (p[v[b] * 3 + j] - p[v[a] * 3 + j]))
        }
      }
      if (pts.length === 6) lens[i] += Math.hypot(pts[0] - pts[3], pts[1] - pts[4], pts[2] - pts[5])
    }
  }
  // Only edges running along a ring measure bending ACROSS it (up and down the part).
  const bendSum = levels.map(() => 0)
  const bendWeight = levels.map(() => 0)
  for (let e = 0; e < bends.a.length; e++) {
    const a = bends.a[e], b = bends.b[e]
    if (!ok(a) || !ok(b)) continue
    const i = Math.round((g[a] + g[b]) / 2 / w) - 1
    if (i < 0 || i >= levels.length) continue
    const along = 1 - ((g[a] - g[b]) / bends.len[e]) ** 2
    if (along <= 0) continue
    bendSum[i] += bends.bend[e] * bends.len[e] * along
    bendWeight[i] += bends.len[e] * along
  }
  // Bend × radius, so it reads the same for any size of toy. Each ring is paired
  // with a neighbor (a crease can be one ring wide) and the stronger pair counts.
  const pair = (i: number) => {
    const ws = bendWeight[i] + (bendWeight[i + 1] ?? 0)
    return ws ? ((bendSum[i] + (bendSum[i + 1] ?? 0)) / ws) * (lens[i] / (2 * Math.PI)) : 0
  }
  const crease = levels.map((_, i) => Math.min(pair(i), i > 0 ? pair(i - 1) : 0))
  return { levels, lens, crease }
}

/** A possible cut, with how strongly the surface creases there (more negative = stronger). */
export interface Crease extends Cut {
  strength: number
}

/**
 * Every crease met walking outward from `tip`, nearest first, until the piece
 * would be more than half the toy. Each is a possible place to cut.
 */
export function creasesFrom(pm: PartModel, tip: number): Crease[] {
  const g = distFrom(pm, tip)
  let far = 0
  for (const x of g) if (Number.isFinite(x)) far = Math.max(far, x)
  const { levels, lens, crease } = ringProfile(pm, g, null, far)
  const out: Crease[] = []
  let covered = 0 // roughly the area within each ring
  for (let i = 1; i + 1 < levels.length; i++) {
    covered += lens[i] * pm.step
    if (covered > MAX_PIECE_AREA * pm.totalArea) break
    // The deepest point of each crease (one per crease, even if it's a few rings wide).
    if (!(crease[i] < CREASE && crease[i] <= crease[i - 1] && crease[i] <= crease[i + 1])) continue
    const c = { tip, distance: levels[i], radius: lens[i] / (2 * Math.PI), strength: crease[i] }
    const last = out[out.length - 1]
    if (last && c.distance - last.distance < 4 * pm.step) {
      if (c.strength < last.strength) out[out.length - 1] = c
    } else out.push(c)
  }
  return out
}

/**
 * A new piece for a point the user clicked: cut at the strongest crease
 * around it, then redo it from the piece's own far end so the cut comes out
 * level. Null when there's no crease to cut at.
 */
export function cutAt(pm: PartModel, vertex: number): Cut | null {
  const first = strongest(creasesFrom(pm, vertex))
  if (!first) return null
  // Keep the redone cut only if it's still mostly the same piece.
  const better = recenter(pm, first, null)
  if (better && overlap(pm, first, better) > 0.6) return plain(better)
  return plain(first)
}

/** How much two cuts' pieces overlap (shared points ÷ points in either). */
function overlap(pm: PartModel, a: Cut, b: Cut): number {
  const ra = regionFrom(pm, a.tip, distFrom(pm, a.tip), a.distance, a.radius, null)
  const rb = regionFrom(pm, b.tip, distFrom(pm, b.tip), b.distance, b.radius, null)
  let both = 0
  let either = 0
  for (let v = 0; v < ra.length; v++) {
    both += ra[v] & rb[v]
    either += ra[v] | rb[v]
  }
  return either ? both / either : 0
}

/** Move a piece's cut to the next crease farther out (+1, bigger) or nearer the tip (-1, smaller). */
export function resizeCut(pm: PartModel, cut: Cut, direction: 1 | -1): Cut {
  const options = creasesFrom(pm, cut.tip)
  if (!options.length) return cut
  let at = 0
  options.forEach((o, i) => {
    if (Math.abs(o.distance - cut.distance) < Math.abs(options[at].distance - cut.distance)) at = i
  })
  return plain(options[at + direction] ?? cut)
}

/** Just the cut, without the extra crease details. */
function plain(c: Cut): Cut {
  return { tip: c.tip, distance: c.distance, radius: c.radius }
}

function strongest(creases: Crease[]): Crease | null {
  return creases.length ? creases.reduce((a, b) => (b.strength < a.strength ? b : a)) : null
}

/**
 * Redo a cut from the far end of its piece: the point sticking out farthest
 * along the piece's axis (from the middle of the cut toward the middle of the
 * piece). That's the top of a head rather than the snout, so rings around it
 * cross the piece straight. Picks the crease nearest to the old cut.
 */
function recenter(pm: PartModel, cut: Cut, allowed: Uint8Array | null): Cut | null {
  const { topo } = pm
  const n = topo.vertexCount
  const region = regionFrom(pm, cut.tip, distFrom(pm, cut.tip), cut.distance, cut.radius, allowed)
  const base: number[] = []
  const own: number[] = []
  for (let v = 0; v < n; v++) {
    if (!region[v]) continue
    own.push(v)
    for (let i = topo.adjStart[v]; i < topo.adjStart[v + 1]; i++)
      if (!region[topo.adjVert[i]]) {
        base.push(v)
        break
      }
  }
  if (base.length < 3) return null
  const tip = axisTip(pm, base, own)
  const g = distFrom(pm, tip)
  let target = 0
  for (const v of base) target += g[v] / base.length
  const options: Cut[] = creasesFrom(pm, tip)
  if (!options.length) return null
  return options.reduce((a, b) => (Math.abs(b.distance - target) < Math.abs(a.distance - target) ? b : a))
}

/** The point of `own` sticking out farthest along the axis from the middle of `base` to the middle of `own`. */
function axisTip(pm: PartModel, base: number[], own: number[]): number {
  const p = pm.topo.positions
  const mid = (vs: number[]) => {
    const c = [0, 0, 0]
    for (const v of vs) for (let j = 0; j < 3; j++) c[j] += p[v * 3 + j] / vs.length
    return c
  }
  const c0 = mid(base)
  const c1 = mid(own)
  const axis = [c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]]
  let tip = own[0]
  let bestOut = -Infinity
  for (const v of own) {
    const out = (p[v * 3] - c0[0]) * axis[0] + (p[v * 3 + 1] - c0[1]) * axis[1] + (p[v * 3 + 2] - c0[2]) * axis[2]
    if (out > bestOut) {
      bestOut = out
      tip = v
    }
  }
  return tip
}

// ---------------------------------------------------------------------------
// Automatic suggestions.

/** One stretch of the model between branch points and necks (used only while suggesting). */
interface Segment {
  id: number
  /** The segment it grows out of, or -1 for the one in the middle. */
  parent: number
  join: 'root' | 'branch' | 'neck'
}

/** Suggested cuts for a model (see the steps at the top of this file). */
export function suggestCuts(pm: PartModel): Cut[] {
  const { topo, step: w, size } = pm
  const n = topo.vertexCount

  // --- 1. Ripple distance from a middle point of each connected piece. ---
  const f = new Float64Array(n).fill(Infinity)
  for (let v = 0; v < n; v++) {
    if (Number.isFinite(f[v])) continue
    const d = geodesic(topo, [middlePoint(topo, v)])
    for (let u = 0; u < n; u++) if (Number.isFinite(d[u])) f[u] = d[u]
    if (!Number.isFinite(f[v])) f[v] = 0 // a lone point with no triangles
  }

  // --- 2. Rings at each level and how they connect (see sweepRings). ---
  const { tracks, vertTrack } = sweepRings(topo, f, w)

  // --- 3. Cut tracks at necks into segments. ---
  const minSide = Math.max(2, Math.round((PINCH_SIDE * size) / w))
  type Piece = { track: number; cutsBefore: number; maxLen: number }
  const pieces: Piece[] = []
  const trackPieces: number[][] = tracks.map(() => [])
  const trackCuts: number[][] = tracks.map(() => []) // level numbers where the track is cut at a neck
  tracks.forEach((t, ti) => {
    const smooth = t.lens.map((_, i) => {
      const a = t.lens.slice(Math.max(0, i - 1), i + 2)
      return a.reduce((x, y) => x + y, 0) / a.length
    })
    const cutIdx: number[] = []
    findPinches(smooth, 0, smooth.length, minSide, cutIdx)
    trackCuts[ti] = cutIdx.map((i) => t.levels[i])
    const ends = [-1, ...cutIdx, t.lens.length - 1]
    for (let p = 0; p + 1 < ends.length; p++) {
      const lens = t.lens.slice(ends[p] + 1, ends[p + 1] + 1)
      trackPieces[ti].push(pieces.length)
      pieces.push({ track: ti, cutsBefore: p, maxLen: lens.length ? Math.max(...lens) : 0 })
    }
  })
  // Which segment each point belongs to: its track, then which side of the necks.
  const vertSeg = new Int32Array(n)
  for (let v = 0; v < n; v++) {
    const ti = vertTrack[v]
    const b = levelBelow(f[v], w)
    let p = 0
    while (p < trackCuts[ti].length && b > trackCuts[ti][p]) p++
    vertSeg[v] = trackPieces[ti][p]
  }

  // --- 4. Which segment each one grows out of. ---
  const segments: Segment[] = pieces.map((pc, id) => {
    const t = tracks[pc.track]
    if (pc.cutsBefore > 0) return { id, parent: id - 1, join: 'neck' }
    if (t.parent < 0) return { id, parent: -1, join: 'root' }
    let q = 0
    while (q < trackCuts[t.parent].length && trackCuts[t.parent][q] < t.levels[0]) q++
    return { id, parent: trackPieces[t.parent][q], join: 'branch' }
  })
  // The ripple from the middle point first spreads as a patch, then wraps
  // round the body and splits into two rings (one heading up, one down).
  // Both are still the body, so the wider one is never a separate piece.
  // (Only while the patch is still growing: a body that narrows and then
  // splits is splitting into legs.)
  const stillGrowing = (lens: number[]) => lens.every((l, i) => l >= 0.9 * Math.max(0, ...lens.slice(0, i)))
  const wrapKids = segments.filter((s) => {
    if (s.join !== 'branch') return false
    const parentTrack = tracks[pieces[s.parent].track]
    return parentTrack.parent < 0 && pieces[s.parent].cutsBefore === 0 &&
      parentTrack.levels.at(-1) === tracks[pieces[s.id].track].levels[0] - 1 && stillGrowing(parentTrack.lens)
  })
  const skip = new Set<number>()
  if (wrapKids.length > 1) skip.add(wrapKids.reduce((a, b) => (pieces[b.id].maxLen > pieces[a.id].maxLen ? b : a)).id)

  // --- 5. Redo each branch from its own tip and move the cut onto the crease. ---
  // (How big the toy is round, roughly, to tell parts from slices of the body:
  // a ball of the same surface area is this far round.)
  const girth = Math.sqrt(Math.PI * pm.totalArea)
  const depth = (s: Segment): number => (s.parent < 0 ? 0 : 1 + depth(segments[s.parent]))
  const confirmed = new Set<number>()
  const cuts: Cut[] = []
  for (const s of [...segments].sort((a, b) => depth(a) - depth(b))) {
    if (s.parent < 0 || skip.has(s.id)) continue
    // Twice: the second time starts from a better-centered tip, which straightens the cut.
    let found = placeCut(pm, vertSeg, segments, s, confirmed)
    if (found) found = placeCut(pm, vertSeg, segments, s, confirmed, 1.25 * found.distance) ?? found
    if (!found || found.distance < BUMP * found.radius) continue // no crease, or a short wide bump
    // A slice off the body's surface (the front of a face) rather than a part
    // sticking out of it: barely sticks out, and joined on by a ring most of
    // the way round the body. (A round ear sticks out as little, but on a small ring.)
    if (found.distance < SHALLOW * found.radius && 2 * Math.PI * found.radius > WIDE_JOIN * girth) continue
    confirmed.add(s.id)
    cuts.push(found)
  }
  // Drop flat patches of the body (the front of a face), then pieces too small to crochet.
  const limbs = cuts.filter((c) => bulge(pm, c) >= (c.radius > WIDE * pm.size ? FLAT_WIDE : FLAT))
  const { parts } = partsFromCuts(pm, limbs)
  const kept = limbs.filter((_, i) => parts[i + 1].area >= TINY_AREA * pm.totalArea)
  return [...kept, ...missedLimbs(pm, kept)]
}

/** How much a piece sticks out: its area compared to the flat disc it's joined on by (1 = flat, 2 = half a ball). */
function bulge(pm: PartModel, c: Cut): number {
  return partsFromCuts(pm, [c]).parts[1].area / (Math.PI * c.radius ** 2)
}

/**
 * Limbs the ripple missed, like a thick tail that melts into the body. Goes
 * to the farthest point from everything seen so far, again and again, and
 * keeps the piece around it if it clearly sticks out.
 */
function missedLimbs(pm: PartModel, cuts: Cut[]): Cut[] {
  const n = pm.topo.vertexCount
  const taken = new Uint8Array(n)
  const take = (c: Cut) => {
    const region = regionFrom(pm, c.tip, distFrom(pm, c.tip), c.distance, c.radius, null)
    for (let v = 0; v < n; v++) if (region[v]) taken[v] = 1
    return region
  }
  for (const c of cuts) take(c)
  const added: Cut[] = []
  const seen = [middlePoint(pm.topo, 0), ...cuts.map((c) => c.tip)]
  for (let tries = 0; tries < MISSED_TRIES; tries++) {
    const d = geodesic(pm.topo, seen, false)
    let far = -1
    for (let v = 0; v < n; v++) if (!taken[v] && Number.isFinite(d[v]) && (far < 0 || d[v] > d[far])) far = v
    if (far < 0) break
    seen.push(far)
    const c = cutAt(pm, far)
    if (!c || c.distance < LONG * c.radius || bulge(pm, c) < LIMB) continue
    const region = regionFrom(pm, c.tip, distFrom(pm, c.tip), c.distance, c.radius, null)
    // It mustn't swallow a piece we already have.
    if (region.some((x, v) => x && taken[v])) continue
    seen.push(c.tip)
    take(c)
    added.push(c)
  }
  return added
}

/**
 * Find where segment `s` really meets the rest and move its boundary there
 * (updating `vertSeg`). Starts from the segment's tip, walks rings outward
 * until they spread over the parent, and cuts at the strongest crease on the
 * way. The cut may move into the parent by about the part's own length, and no
 * farther than `maxDistance` from the tip. Null when there's no crease.
 */
function placeCut(pm: PartModel, vertSeg: Int32Array, segments: Segment[], s: Segment, confirmed: Set<number>, maxDistance = Infinity): Cut | null {
  const { topo, size } = pm
  const n = topo.vertexCount
  // It may take points from anything except parts already settled elsewhere (like the other ear).
  const inSub = new Set<number>([s.id])
  for (let grew = true; grew; ) {
    grew = false
    for (const o of segments) if (o.parent >= 0 && inSub.has(o.parent) && !inSub.has(o.id)) inSub.add(o.id), (grew = true)
  }
  const ancestors = new Set<number>()
  for (let a = s.parent; a >= 0; a = segments[a].parent) ancestors.add(a)
  const settled = new Set<number>()
  for (const c of confirmed) {
    if (ancestors.has(c)) continue
    for (const o of segments) {
      let a = o.id
      while (a >= 0 && a !== c) a = segments[a].parent
      if (a === c) settled.add(o.id) // c and everything hanging off it
    }
  }
  const free = new Uint8Array(n)
  for (let v = 0; v < n; v++) if (!settled.has(vertSeg[v])) free[v] = 1
  const base: number[] = [] // points of s on its current cut
  const own: number[] = []
  for (let v = 0; v < n; v++) {
    if (vertSeg[v] !== s.id) continue
    own.push(v)
    for (let i = topo.adjStart[v]; i < topo.adjStart[v + 1]; i++)
      if (!inSub.has(vertSeg[topo.adjVert[i]])) {
        base.push(v)
        break
      }
  }
  if (base.length < 3) return null // too small to be a part
  // It may grow into its parent by about its own length (enough for half an
  // ear to find its base, not enough for a head to run down to the feet).
  const fromBase = geodesic(topo, base, false, free)
  let partLength = 0
  for (const v of own) partLength = Math.max(partLength, fromBase[v])
  const extend = Math.max(EXTEND * partLength, MIN_EXTEND * size)
  const allowed = new Uint8Array(n)
  for (let v = 0; v < n; v++) if (free[v] && (inSub.has(vertSeg[v]) || fromBase[v] <= extend)) allowed[v] = 1

  const tip = axisTip(pm, base, own)
  const g = geodesic(topo, [tip], true, allowed)
  let reach = 0
  for (const v of base) reach = Math.max(reach, g[v])
  const { levels, lens, crease } = ringProfile(pm, g, allowed, Math.min(2.5 * reach, maxDistance))

  // Walk outward from a quarter of the way along until the rings spread over
  // the parent (much wider than this part, or the piece would be more than
  // half the toy). The strongest crease on the way
  // is the cut: the shoulder rather than the wrist, the neck rather than a
  // ridge on the chest.
  let partMax = 0
  for (let i = 0; i < levels.length && levels[i] <= reach; i++) partMax = Math.max(partMax, lens[i])
  let best = -1
  let covered = 0 // roughly the area within each ring
  for (let i = 0; i < levels.length; i++) {
    covered += lens[i] * pm.step
    if (lens[i] > SPREAD * partMax || covered > MAX_PIECE_AREA * pm.totalArea) break
    if (levels[i] < 0.25 * reach || lens[i] === 0) continue
    if (crease[i] < CREASE && (best < 0 || crease[i] < crease[best])) best = i
  }
  if (best < 0) return null

  const cut: Cut = { tip, distance: levels[best], radius: lens[best] / (2 * Math.PI) }
  const inPart = regionFrom(pm, tip, g, cut.distance, cut.radius, allowed)
  for (let v = 0; v < n; v++) {
    if (inPart[v] && !inSub.has(vertSeg[v]) && !settled.has(vertSeg[v])) vertSeg[v] = s.id
    else if (!inPart[v] && vertSeg[v] === s.id) vertSeg[v] = s.parent
  }
  return cut
}

/** Index of the highest ring level at or below distance x (level j sits at (j + 1) * w). */
function levelBelow(x: number, w: number): number {
  return x > 0 ? Math.ceil(x / w) - 1 : 0
}

/**
 * A point roughly in the middle of the connected piece containing `v`: halfway
 * along the longest walk across it (e.g. foot to ear tip), so usually the chest
 * or neck.
 */
function middlePoint(topo: Topology, v: number): number {
  const far = (d: Float64Array) => {
    let best = v
    for (let u = 0; u < d.length; u++) if (Number.isFinite(d[u]) && d[u] > d[best]) best = u
    return best
  }
  const a = far(geodesic(topo, [v], false))
  const da = geodesic(topo, [a], false)
  const db = geodesic(topo, [far(da)], false)
  let best = v
  let bestScore = Infinity
  for (let u = 0; u < da.length; u++) {
    const score = Math.max(da[u], db[u])
    if (score < bestScore) {
      bestScore = score
      best = u
    }
  }
  return best
}

/** Recursively find necks: the narrowest ring that's clearly narrower than both sides. */
function findPinches(lens: number[], lo: number, hi: number, minSide: number, out: number[]) {
  let best = -1
  let bestRatio = PINCH
  for (let i = lo + minSide; i < hi - minSide; i++) {
    let before = 0
    for (let j = lo; j <= i; j++) before = Math.max(before, lens[j])
    let after = 0
    for (let j = i; j < hi; j++) after = Math.max(after, lens[j])
    const ratio = lens[i] / Math.min(before, after)
    if (ratio < bestRatio) {
      bestRatio = ratio
      best = i
    }
  }
  if (best < 0) return
  findPinches(lens, lo, best, minSide, out)
  out.push(best)
  findPinches(lens, best + 1, hi, minSide, out)
  out.sort((a, b) => a - b)
}

function triArea(p: Float64Array, a: number, b: number, c: number): number {
  const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2]
  const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2
}

// ---------------------------------------------------------------------------
// Surface bending.

/** Signed bend across every edge: negative where the surface folds inward (a crease). */
interface Bends {
  a: Int32Array
  b: Int32Array
  len: Float64Array
  /** Bend angle divided by edge length (a curvature); negative = concave. */
  bend: Float64Array
  /** Each point's most inward bend among its edges. */
  vertMin: Float64Array
}

function edgeBends(topo: Topology): Bends {
  const { positions: p, index } = topo
  const n = topo.vertexCount
  const normal = (t: number) => {
    const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2]
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2]
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1
    return [nx / l, ny / l, nz / l]
  }
  // Is the mesh inside out? (Its volume comes out negative.)
  let volume = 0
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3
    volume += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c])
  }
  const flip = volume < 0 ? -1 : 1
  const firstFace = new Map<number, number>()
  const A: number[] = [], B: number[] = [], L: number[] = [], K: number[] = []
  for (let t = 0; t < index.length / 3; t++)
    for (let k = 0; k < 3; k++) {
      const a = index[t * 3 + k], b = index[t * 3 + ((k + 1) % 3)]
      const key = a < b ? a * n + b : b * n + a
      const other = firstFace.get(key)
      if (other === undefined) {
        firstFace.set(key, t)
        continue
      }
      const n1 = normal(other), n2 = normal(t)
      const d = index[t * 3 + ((k + 2) % 3)] // corner of this triangle across the edge
      const above = n1[0] * (p[d * 3] - p[a * 3]) + n1[1] * (p[d * 3 + 1] - p[a * 3 + 1]) + n1[2] * (p[d * 3 + 2] - p[a * 3 + 2])
      const angle = Math.acos(Math.max(-1, Math.min(1, n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2])))
      const len = Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
      A.push(a)
      B.push(b)
      L.push(len)
      K.push(((above * flip > 0 ? -1 : 1) * angle) / (len || 1))
    }
  let vertMin = new Float64Array(n)
  K.forEach((k, e) => {
    vertMin[A[e]] = Math.min(vertMin[A[e]], k)
    vertMin[B[e]] = Math.min(vertMin[B[e]], k)
  })
  // Average with neighbors a few times, so small bumps in the surface (common
  // on AI models) don't look like creases; a real crease line survives.
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float64Array(n)
    for (let v = 0; v < n; v++) {
      let sum = vertMin[v]
      for (let i = topo.adjStart[v]; i < topo.adjStart[v + 1]; i++) sum += vertMin[topo.adjVert[i]]
      next[v] = sum / (1 + topo.adjStart[v + 1] - topo.adjStart[v])
    }
    vertMin = next
  }
  return { a: Int32Array.from(A), b: Int32Array.from(B), len: Float64Array.from(L), bend: Float64Array.from(K), vertMin }
}

// ---------------------------------------------------------------------------
// Following rings outward from the middle point.

/** One ring followed outward from level to level. */
interface Track {
  levels: number[]
  lens: number[]
  /** Track it branched off from (-1: it started at a middle point). */
  parent: number
}

/**
 * Cut the surface at ripple distances w, 2w, 3w... Each cut gives one or more
 * rings ("loops"). Between two neighboring cuts the surface falls into
 * separate "bands"; a band connects the rings below it to the rings above it.
 * Walking the bands outward tells us where rings split (branches) and lets us
 * follow each ring as a "track".
 */
function sweepRings(topo: Topology, f: Float64Array, w: number) {
  const n = topo.vertexCount
  const idx = topo.index
  // band[v] = j: v lies between cut j - 1 and cut j (cut j is at distance (j + 1) * w).
  const band = new Int32Array(n)
  for (let v = 0; v < n; v++) band[v] = levelBelow(f[v], w)

  // Unique edges, lower-band end first.
  const edgeId = new Map<number, number>()
  const ea: number[] = []
  const eb: number[] = []
  const faceEdges = new Int32Array(idx.length)
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      let a = idx[t + k]
      let b = idx[t + ((k + 1) % 3)]
      const key = a < b ? a * n + b : b * n + a
      let e = edgeId.get(key)
      if (e === undefined) {
        if (band[a] > band[b] || (band[a] === band[b] && f[a] > f[b])) [a, b] = [b, a]
        e = ea.length
        edgeId.set(key, e)
        ea.push(a)
        eb.push(b)
      }
      faceEdges[t + k] = e
    }
  const E = ea.length
  // One "node" per (edge, cut it crosses). Edge e crosses cuts band[ea] .. band[eb] - 1.
  const nodeBase = new Int32Array(E + 1)
  for (let e = 0; e < E; e++) nodeBase[e + 1] = nodeBase[e] + band[eb[e]] - band[ea[e]]
  const node = (e: number, j: number) => nodeBase[e] + j - band[ea[e]]
  const crossPoint = (e: number, j: number, out: number[], o: number) => {
    const a = ea[e], b = eb[e]
    const s = ((j + 1) * w - f[a]) / (f[b] - f[a])
    for (let k = 0; k < 3; k++) out[o + k] = topo.positions[a * 3 + k] + s * (topo.positions[b * 3 + k] - topo.positions[a * 3 + k])
  }

  // Join the crossing points of each triangle into rings.
  const ring = new UnionFind(nodeBase[E])
  const segA: number[] = []
  const segLen: number[] = []
  const pts = [0, 0, 0, 0, 0, 0]
  for (let t = 0; t < idx.length; t += 3) {
    const lo = Math.min(band[idx[t]], band[idx[t + 1]], band[idx[t + 2]])
    const hi = Math.max(band[idx[t]], band[idx[t + 1]], band[idx[t + 2]])
    for (let j = lo; j < hi; j++) {
      const crossing: number[] = []
      for (let k = 0; k < 3; k++) {
        const e = faceEdges[t + k]
        if (band[ea[e]] <= j && band[eb[e]] > j) crossing.push(e)
      }
      if (crossing.length !== 2) continue
      const n1 = node(crossing[0], j)
      ring.union(n1, node(crossing[1], j))
      crossPoint(crossing[0], j, pts, 0)
      crossPoint(crossing[1], j, pts, 3)
      segA.push(n1)
      segLen.push(Math.hypot(pts[0] - pts[3], pts[1] - pts[4], pts[2] - pts[5]))
    }
  }
  const loopOf = new Int32Array(nodeBase[E]).fill(-1)
  const loopLevel: number[] = []
  const loopLen: number[] = []
  const rootLoop = new Map<number, number>()
  for (let e = 0; e < E; e++)
    for (let j = band[ea[e]]; j < band[eb[e]]; j++) {
      const r = ring.find(node(e, j))
      let l = rootLoop.get(r)
      if (l === undefined) {
        l = loopLevel.length
        rootLoop.set(r, l)
        loopLevel.push(j)
        loopLen.push(0)
      }
      loopOf[node(e, j)] = l
    }
  segA.forEach((nd, i) => (loopLen[loopOf[nd]] += segLen[i]))
  const L = loopLevel.length

  // Bands: points between the same two cuts that are connected, plus the
  // upper side (UP) and lower side (DOWN) of each ring touching them.
  const UP = (l: number) => n + 2 * l
  const DOWN = (l: number) => n + 2 * l + 1
  const bandUF = new UnionFind(n + 2 * L)
  for (let e = 0; e < E; e++) {
    const a = ea[e], b = eb[e]
    if (band[a] === band[b]) {
      bandUF.union(a, b)
      continue
    }
    for (let j = band[a]; j < band[b]; j++) {
      const l = loopOf[node(e, j)]
      if (band[b] === j + 1) bandUF.union(UP(l), b)
      else bandUF.union(UP(l), DOWN(loopOf[node(e, j + 1)]))
      if (band[a] === j) bandUF.union(DOWN(l), a)
    }
  }
  // Rings below and above each band.
  const below = new Map<number, number[]>()
  const above = new Map<number, number[]>()
  const bandLevel = new Map<number, number>()
  const add = (m: Map<number, number[]>, k: number, l: number) => (m.get(k) ?? m.set(k, []).get(k)!).push(l)
  for (let l = 0; l < L; l++) {
    const u = bandUF.find(UP(l))
    add(below, u, l)
    bandLevel.set(u, loopLevel[l] + 1)
    const d = bandUF.find(DOWN(l))
    add(above, d, l)
    bandLevel.set(d, loopLevel[l])
  }
  for (let v = 0; v < n; v++) bandLevel.set(bandUF.find(v), band[v])
  const bandsInOrder = [...bandLevel.keys()].sort((a, b) => bandLevel.get(a)! - bandLevel.get(b)!)

  // Walk the bands outward, following rings as tracks.
  const tracks: Track[] = []
  const loopTrack = new Int32Array(L).fill(-1)
  const bandOwner = new Map<number, number>()
  const assign = (l: number, t: number) => {
    loopTrack[l] = t
    tracks[t].levels.push(loopLevel[l])
    tracks[t].lens.push(loopLen[l])
  }
  const newTrack = (parent: number) => tracks.push({ levels: [], lens: [], parent }) - 1
  for (const b of bandsInOrder) {
    const lower = below.get(b) ?? []
    const upper = [...(above.get(b) ?? [])].sort((x, y) => loopLen[y] - loopLen[x])
    // Rings merging (two ripples meeting): the widest carries on.
    const parents = [...new Set(lower.map((l) => loopTrack[l]))].filter((t) => t >= 0)
    const P = parents.length
      ? parents.reduce((x, y) => (tracks[y].lens[tracks[y].lens.length - 1] > tracks[x].lens[tracks[x].lens.length - 1] ? y : x))
      : newTrack(-1)
    bandOwner.set(b, P)
    if (upper.length === 1) assign(upper[0], P)
    else if (upper.length > 1) {
      // A ring splitting: a clearly widest ring is the same part carrying on.
      const dominant = loopLen[upper[1]] * DOMINANT < loopLen[upper[0]]
      upper.forEach((l, i) => assign(l, dominant && i === 0 ? P : newTrack(P)))
    }
  }
  const vertTrack = new Int32Array(n)
  for (let v = 0; v < n; v++) vertTrack[v] = bandOwner.get(bandUF.find(v)) ?? 0
  return { tracks, vertTrack }
}

class UnionFind {
  private p: Int32Array
  constructor(size: number) {
    this.p = new Int32Array(size).map((_, i) => i)
  }
  find(x: number): number {
    const p = this.p
    while (p[x] !== x) {
      p[x] = p[p[x]]
      x = p[x]
    }
    return x
  }
  union(a: number, b: number) {
    this.p[this.find(a)] = this.find(b)
  }
}
