// Write a crochet pattern for each piece found by parts.ts.
//
// Real crochet rounds are rings at equal distance from the magic ring,
// measured along the fabric. So for each piece we pick where the magic ring
// goes, measure surface distances from there (geodesic.ts), and read off the
// length of the ring every row-height along. That works the same for a leg
// pointing down, an arm pointing sideways or an ear on top.
//
// - A piece sewn onto another (an ear, an arm) starts at its far end and
//   stops at the cut, left open to stuff and sew on.
// - The main body starts at its lowest point and closes at the top.
// - Holes left where other pieces were cut off are filled in first: the
//   body is crocheted closed there and the pieces are sewn on top.

import { buildTopology, geodesic, levelLengths, type Topology } from './geodesic'
import { roundField, roundLevels } from './roundField'
import type { PartGrouping } from './parts'
import { NO_EDIT, stretchMesh, type Frame, type PieceEdit } from './pose'
import { chartRounds, nearestFraction, traceRings, type Ring } from './chart'
import { finishChart, type Opening } from './finish'
import { closeOff, DEFAULT_GAUGE, tidyCounts, type Gauge, type PatternPiece, type PatternResult } from './pieces'
import type { MeshData } from './slice'
import { stitchCountsFromCircumferences } from './stitches'

/** A piece needs at least this many rounds to be worth crocheting. */
const MIN_ROUNDS = 2

export interface PartsPattern extends PatternResult {
  /** A short name for every part (index = part id), e.g. "Ear". */
  partNames: string[]
  /** Which part ids each written piece covers ("make 2" pieces cover two). */
  pieceParts: number[][]
}

/**
 * Every piece cut out on its own. `placed` is the model stood up and sized in
 * cm (same points and triangles as the mesh the grouping was made from).
 */
export function pieceShapes(placed: MeshData, grouping: PartGrouping): PieceShape[] {
  const { parts, faceParts } = grouping
  return parts.map((p) => pieceShape(placed, faceParts, p.id, p.parent, parts.length))
}

/**
 * The pattern for every piece. `edits` (one per part, optional) are the
 * changes the user made to each piece's size and shape.
 */
export function patternFromParts(shapes: PieceShape[], grouping: PartGrouping, gauge: Gauge = DEFAULT_GAUGE, tidy = true, edits: PieceEdit[] = []): PartsPattern {
  const { parts } = grouping
  const warnings: string[] = []
  const info = shapes
  const names = nameParts(grouping, info)

  type Written = { part: number; counts: number[]; open: boolean; rings: (Ring | null)[]; holes: Measured['holes']; endFor: number; trueRings: number }
  const written: Written[] = []
  let dropped = 0
  for (const p of parts) {
    if (p.area === 0) continue
    const measured = ringsOf(info[p.id], gauge, edits[p.id] ?? NO_EDIT)
    const circs = measured?.lens
    if (!measured || !circs || circs.length < MIN_ROUNDS) {
      dropped++
      continue
    }
    let open = p.parent >= 0 && info[p.id].hasOpenEnd
    // A piece sewn on right at the far end (a head on top of the body): leave the end open for it.
    const atEnd = open ? undefined : measured.holes.find((h) => h.round >= circs.length - 2)
    if (atEnd) open = true
    let counts = stitchCountsFromCircumferences(circs, gauge.stitchWidth)
    if (tidy) counts = tidyCounts(counts)
    if (!open) counts = closeOff(counts, tidy ? 6 : 1)
    written.push({ part: p.id, counts, open, rings: measured.rings, holes: measured.holes.filter((h) => h !== atEnd), endFor: atEnd ? atEnd.part : -1, trueRings: measured.trueRings })
  }
  // Only pieces that are actually made get openings.
  const made = new Set(written.map((w) => w.part))
  if (dropped > 0) warnings.push(`${dropped} tiny piece${dropped > 1 ? 's were' : ' was'} too small to crochet and left out. Make the toy bigger or join ${dropped > 1 ? 'them' : 'it'} back on.`)

  // Matching pieces (left and right ear) become one piece with "make 2".
  type Group = Written & { parts: number[] }
  const groups: Group[] = []
  for (const w of written) {
    const twin = groups.find((g) => g.part !== 0 && w.part !== 0 && names[g.part] === names[w.part] &&
      parts[g.part].parent === parts[w.part].parent && g.open === w.open && similar(g.counts, w.counts))
    if (twin) twin.parts.push(w.part)
    else groups.push({ ...w, parts: [w.part] })
  }
  // Main body first, then biggest pieces first.
  const size = (g: Group) => g.counts.reduce((a, b) => a + b, 0)
  groups.sort((a, b) => (a.part === 0 ? -1 : b.part === 0 ? 1 : size(b) - size(a)))
  const total: Record<string, number> = {}
  for (const g of groups) total[names[g.part]] = (total[names[g.part]] ?? 0) + 1
  const seen: Record<string, number> = {}
  const pieces: PatternPiece[] = groups.map((g) => {
    const base = names[g.part]
    seen[base] = (seen[base] ?? 0) + 1
    const name = total[base] > 1 ? `${base} ${seen[base]}` : base
    const parent = parts[g.part].parent
    const note = [
      g.parts.length > 1 ? `make ${g.parts.length}` : '',
      g.open && parent >= 0 ? `start at the tip; leave the last round open, stuff, and sew onto the ${names[parent].toLowerCase()}` : '',
      g.endFor >= 0 ? `leave the last round open: the ${names[g.endFor].toLowerCase()} is sewn on over it` : '',
    ].filter(Boolean).join('; ')
    // The flat chart, and where in each round the incs and decs go; then
    // openings where other pieces are sewn on, and taller stitches where the
    // rounds are farther apart (finish.ts).
    const openings: Opening[] = g.holes.filter((h) => made.has(h.part)).map((h) => ({ round: h.round, u: h.u, size: h.size, name: names[h.part] }))
    const chart = finishChart(chartRounds(g.counts, g.rings, gauge.stitchWidth, gauge.rowHeight), g.rings.slice(0, g.trueRings), openings, gauge.stitchWidth, gauge.rowHeight)
    return { name, counts: g.counts, chart, rings: g.rings, ...(note ? { note } : {}), ...(g.open ? { open: true } : {}) }
  })
  return { pieces, warnings, maxLoops: parts.length, partNames: names, pieceParts: groups.map((g) => g.parts) }
}

/** Two pieces are the same if they have about the same rounds. */
function similar(a: number[], b: number[]): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) if (Math.abs(a[i] - b[i]) > Math.max(2, 0.15 * a[i])) return false
  return true
}

/** One piece cut out on its own, with its holes filled and where its rounds start. */
export interface PieceShape {
  mesh: MeshData
  /** The original model's triangle for each of the piece's own triangles (the filled-in holes come after these). */
  faces: number[]
  /** Where it's sewn on and which way it points (see pose.ts). */
  frame: Frame
  /** Where the magic ring goes (a point of `mesh`). */
  start: number
  /** Points around the edge where it's sewn on (empty for a closed piece). */
  openEdge: number[]
  hasOpenEnd: boolean
  /** Center and size, for naming it. */
  center: number[]
  min: number[]
  max: number[]
  /** Points in the piece itself (not the filled-in holes). */
  realPoints: number
  /** Holes filled in where other pieces are sewn on: the middle point added to fill it, its edge, and which part goes there. */
  holes: { center: number; edges: [number, number][]; part: number }[]
}

function pieceShape(placed: MeshData, faceParts: Int32Array, part: number, parent: number, partCount: number): PieceShape {
  const idx = placed.index!
  const pos = placed.positions
  const nAll = pos.length / 3
  // Which part is across each edge.
  const across = new Map<number, number>()
  const key = (a: number, b: number) => (a < b ? a * nAll + b : b * nAll + a)
  for (let t = 0; t < faceParts.length; t++)
    for (let k = 0; k < 3; k++) {
      const a = idx[t * 3 + k], b = idx[t * 3 + ((k + 1) % 3)]
      const kk = key(a, b)
      const other = across.get(kk)
      // Store "the part of the first triangle seen"; a second triangle of a different part marks a boundary.
      if (other === undefined) across.set(kk, faceParts[t])
      else if (other !== faceParts[t]) across.set(kk, faceParts[t] === part ? other : faceParts[t])
    }
  const local = new Map<number, number>()
  const positions: number[] = []
  const index: number[] = []
  const id = (v: number) => {
    let j = local.get(v)
    if (j === undefined) {
      j = positions.length / 3
      local.set(v, j)
      positions.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2])
    }
    return j
  }
  const edgeUse = new Map<number, number>()
  const faces: number[] = []
  for (let t = 0; t < faceParts.length; t++) {
    if (faceParts[t] !== part) continue
    faces.push(t)
    for (let k = 0; k < 3; k++) {
      index.push(id(idx[t * 3 + k]))
      const kk = key(idx[t * 3 + k], idx[t * 3 + ((k + 1) % 3)])
      edgeUse.set(kk, (edgeUse.get(kk) ?? 0) + 1)
    }
  }
  const realPoints = positions.length / 3
  // Edges used once are on a hole. Group them into holes and note which part is across.
  const holeEdges: [number, number, number][] = [] // local a, local b, part across
  const parentOf = new Int32Array(realPoints).map((_, i) => i)
  const find = (x: number): number => (parentOf[x] === x ? x : (parentOf[x] = find(parentOf[x])))
  for (let t = 0; t < faceParts.length; t++) {
    if (faceParts[t] !== part) continue
    for (let k = 0; k < 3; k++) {
      const a = idx[t * 3 + k], b = idx[t * 3 + ((k + 1) % 3)]
      const kk = key(a, b)
      if (edgeUse.get(kk) !== 1) continue
      const la = local.get(a)!, lb = local.get(b)!
      holeEdges.push([la, lb, across.get(kk) ?? -1])
      parentOf[find(la)] = find(lb)
    }
  }
  const holes = new Map<number, { edges: [number, number][]; votes: number[] }>()
  for (const [a, b, other] of holeEdges) {
    const r = find(a)
    let h = holes.get(r)
    if (!h) holes.set(r, (h = { edges: [], votes: new Array(partCount + 1).fill(0) }))
    h.edges.push([a, b])
    h.votes[other < 0 ? partCount : other]++
  }
  // The hole toward the parent is the open end where the piece is sewn on.
  // Fill every other hole with a fan of triangles to a new center point (the
  // piece is crocheted closed there, and the smaller piece sewn on top).
  const openEdge: number[] = []
  const filled: PieceShape['holes'] = []
  for (const h of holes.values()) {
    const pts = new Set(h.edges.flat())
    if (parent >= 0 && h.votes.indexOf(Math.max(...h.votes)) === parent) {
      openEdge.push(...pts)
      continue
    }
    const c = [0, 0, 0]
    for (const v of pts) for (let j = 0; j < 3; j++) c[j] += positions[v * 3 + j] / pts.size
    const center = positions.length / 3
    positions.push(c[0], c[1], c[2])
    for (const [a, b] of h.edges) index.push(b, a, center) // reversed, to face outward like the rest
    // Which part is across most of its edge (the piece sewn on there).
    let across = -1
    for (let q = 0; q < partCount; q++) if (q !== part && h.votes[q] > 0 && (across < 0 || h.votes[q] > h.votes[across])) across = q
    filled.push({ center, edges: h.edges, part: across })
  }
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const center = [0, 0, 0]
  for (let v = 0; v < realPoints; v++)
    for (let j = 0; j < 3; j++) {
      const x = positions[v * 3 + j]
      min[j] = Math.min(min[j], x)
      max[j] = Math.max(max[j], x)
      center[j] += x / realPoints
    }
  const mesh = { positions, index }
  const hasOpenEnd = openEdge.length > 0
  const start = realPoints > 0 ? magicRingPoint(buildTopology(mesh), openEdge, realPoints) : 0
  // Pivot: the middle of where it's sewn on (for the body: its middle). Axis: toward the magic ring.
  const pivot: [number, number, number] = [center[0], center[1], center[2]]
  let axis: [number, number, number] = [0, 1, 0]
  if (hasOpenEnd) {
    pivot.fill(0)
    for (const v of openEdge) for (let j = 0; j < 3; j++) pivot[j] += positions[v * 3 + j] / openEdge.length
    const a = [0, 1, 2].map((j) => positions[start * 3 + j] - pivot[j])
    const len = Math.hypot(a[0], a[1], a[2])
    if (len > 0) axis = [a[0] / len, a[1] / len, a[2] / len]
  }
  return { mesh, faces, frame: { pivot, axis }, start, openEdge, hasOpenEnd, center, min, max, realPoints, holes: filled }
}

/**
 * Where the magic ring goes: for a piece sewn onto another, the point
 * farthest from where it's sewn on; for the body, the middle of its bottom.
 *
 * (Not simply its lowest point: on a sitting toy that's somewhere on the edge
 * of the seat, and every round comes out lopsided, needing taller stitches
 * on one side all the way up.) The middle of the bottom is the point on the
 * underside right below the middle of the piece.
 */
function magicRingPoint(topo: Topology, openEdge: number[], realPoints: number): number {
  const p = topo.positions
  let start = 0
  if (openEdge.length > 0) {
    const fromEdge = geodesic(topo, openEdge)
    for (let v = 0; v < realPoints; v++) if (Number.isFinite(fromEdge[v]) && fromEdge[v] > fromEdge[start]) start = v
    return start
  }
  let minY = Infinity, maxY = -Infinity
  const c = [0, 0]
  for (let v = 0; v < realPoints; v++) {
    minY = Math.min(minY, p[v * 3 + 1])
    maxY = Math.max(maxY, p[v * 3 + 1])
    c[0] += p[v * 3] / realPoints
    c[1] += p[v * 3 + 2] / realPoints
  }
  // Among the points on the underside (the lowest part of the piece), the one nearest straight below the middle.
  const band = minY + BOTTOM_BAND * (maxY - minY)
  let best = Infinity
  for (let v = 0; v < realPoints; v++) {
    if (p[v * 3 + 1] > band) continue
    const d = (p[v * 3] - c[0]) ** 2 + (p[v * 3 + 2] - c[1]) ** 2
    // A little preference for lower points, so it's on the bottom rather than up inside a dip.
    const score = d + (p[v * 3 + 1] - minY) ** 2
    if (score < best) {
      best = score
      start = v
    }
  }
  return start
}

/**
 * Where a closed piece's rounds close up: the middle of its top (the point on
 * the top side right above the middle of the piece), like the magic ring at
 * the bottom. Rounds then go straight up instead of leaning toward whatever
 * sticks out farthest.
 */
function topMiddle(p: ArrayLike<number>, realPoints: number, start: number): number {
  let minY = Infinity, maxY = -Infinity
  const c = [0, 0]
  for (let v = 0; v < realPoints; v++) {
    minY = Math.min(minY, p[v * 3 + 1])
    maxY = Math.max(maxY, p[v * 3 + 1])
    c[0] += p[v * 3] / realPoints
    c[1] += p[v * 3 + 2] / realPoints
  }
  const band = maxY - BOTTOM_BAND * (maxY - minY)
  let best = Infinity
  let end = start
  for (let v = 0; v < realPoints; v++) {
    if (p[v * 3 + 1] < band || v === start) continue
    const score = (p[v * 3] - c[0]) ** 2 + (p[v * 3 + 2] - c[1]) ** 2 + (maxY - p[v * 3 + 1]) ** 2
    if (score < best) {
      best = score
      end = v
    }
  }
  return end
}

/** The underside: the lowest this share of the piece's height. */
const BOTTOM_BAND = 0.15

/**
 * Ring length at every round of a piece, from the magic ring outward.
 * Null if the piece is empty.
 */
/** Every round's ring: its length, and its line on the piece (for the chart). */
interface Measured {
  lens: number[]
  rings: (Ring | null)[]
  /** Holes where other pieces are sewn on: the round through the middle, where along it, how far round (cm), and the part. */
  holes: { round: number; u: number; size: number; part: number }[]
  /** Rounds whose rings are where the round really goes (after these, near an open edge, they're pulled in). */
  trueRings: number
}

/** Rings already worked out, per piece and size (changing one piece shouldn't redo the others). */
const ringCache = new WeakMap<PieceShape, Map<string, Measured | null>>()

function ringsOf(shape: PieceShape, gauge: Gauge, edit: PieceEdit): Measured | null {
  let cache = ringCache.get(shape)
  if (!cache) ringCache.set(shape, (cache = new Map()))
  const key = `${gauge.rowHeight}|${gauge.stitchWidth}|${edit.size}|${edit.length}|${edit.width}`
  if (!cache.has(key)) cache.set(key, measureRings(shape, gauge.rowHeight, gauge.stitchWidth, edit))
  return cache.get(key)!
}

function measureRings(shape: PieceShape, rowHeight: number, stitchWidth: number, edit: PieceEdit): Measured | null {
  if (shape.realPoints === 0) return null
  const mesh = stretchMesh(shape.mesh, shape.frame, edit)
  const topo = buildTopology(mesh)
  // Where the rounds go: from the magic ring to the open edge (or, for a closed
  // piece, to its farthest point), each round one single loop (see roundField.ts).
  const walk = geodesic(topo, [shape.start])
  const d = roundField(topo, shape.start, shape.hasOpenEnd ? shape.openEdge : [topMiddle(mesh.positions, shape.realPoints, shape.start)], walk, shape.realPoints)
  let total = 0
  if (shape.hasOpenEnd) {
    for (const v of shape.openEdge) total += d[v] / shape.openEdge.length // stop at the cut
  } else {
    for (const x of d) if (Number.isFinite(x)) total = Math.max(total, x) // go all the way round
  }
  const seam = seamDirection(shape.frame.axis)
  const outward = facesOutward(mesh) ? 1 : -1
  // Spaced so the tightest side gets plain sc; elsewhere stitches get taller.
  const levels = roundLevels(total, rowHeight, stitchWidth, (L) => traceRings(topo, d, [L], seam, outward, shape.realPoints)[0])
  const lens = levelLengths(topo, d, levels)
  if (!shape.hasOpenEnd) {
    const rings = traceRings(topo, d, levels, seam, outward, shape.realPoints)
    return { lens, rings, holes: holesOn(shape, mesh, d, levels, rings), trueRings: rings.length }
  }
  // Near a slanted open edge the rings bend to follow it and flare out (and
  // the edge itself zig-zags along triangle edges, so it measures too long).
  // From the round that first reaches the edge (by walking distance; the
  // rounds' distances are averages of walking distance), keep the size of the
  // last full ring.
  let near = Infinity
  for (const v of shape.openEdge) near = Math.min(near, walk[v])
  const lastFull = levelLengths(topo, d, [near * 0.999])[0]
  for (let k = 0; k < levels.length; k++) if (levels[k] > near) lens[k] = lastFull
  // The rings themselves go all the way to the edge (each round is one loop,
  // so they can't run off the piece), so Follow Along covers the whole piece.
  // The last ring is the edge itself: keep it a hair inside, where it's a clean loop.
  const ringLevels = levels.map((L) => Math.min(L, total - 0.25 * rowHeight))
  const rings = traceRings(topo, d, ringLevels, seam, outward, shape.realPoints)
  return { lens, rings, holes: holesOn(shape, mesh, d, ringLevels, rings), trueRings: levels.filter((L) => L <= total - 0.25 * rowHeight).length }
}

/** Where each filled-in hole is among the rounds. */
function holesOn(shape: PieceShape, mesh: MeshData, d: ArrayLike<number>, levels: number[], rings: (Ring | null)[]): Measured['holes'] {
  const p = mesh.positions
  const out: Measured['holes'] = []
  for (const h of shape.holes) {
    if (h.part < 0 || !Number.isFinite(d[h.center])) continue
    // The round whose level is nearest the middle of the hole.
    let round = 0
    for (let k = 1; k < levels.length; k++) if (Math.abs(levels[k] - d[h.center]) < Math.abs(levels[round] - d[h.center])) round = k
    const ring = rings[round]
    if (!ring) continue
    let size = 0
    for (const [a, b] of h.edges) size += Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
    // (The edge zig-zags along triangle edges, so it measures about a tenth too long.)
    const c = [p[h.center * 3], p[h.center * 3 + 1], p[h.center * 3 + 2]]
    out.push({ round, u: nearestFraction(ring, c), size: size * 0.9, part: h.part })
  }
  return out
}


/**
 * Where the rounds start (the seam, where the stitch marker goes): at the
 * back, as in most patterns. For a piece pointing forward or back (a snout,
 * a tail), underneath instead.
 */
function seamDirection(axis: number[]): number[] {
  const back = [0, 0, -1]
  const along = axis[0] * back[0] + axis[1] * back[1] + axis[2] * back[2]
  const pref = Math.abs(along) > 0.8 ? [0, -1, 0] : back
  const a = pref[0] * axis[0] + pref[1] * axis[1] + pref[2] * axis[2]
  const v = pref.map((x, j) => x - a * axis[j])
  const len = Math.hypot(v[0], v[1], v[2]) || 1
  return v.map((x) => x / len)
}

/** Do the triangles face outward (counterclockwise seen from outside)? Checked with the signed volume. */
function facesOutward(mesh: MeshData): boolean {
  const p = mesh.positions
  const idx = mesh.index!
  const c = [0, 0, 0]
  const n = p.length / 3
  for (let v = 0; v < n; v++) for (let j = 0; j < 3; j++) c[j] += p[v * 3 + j] / n
  let vol = 0
  for (let t = 0; t < idx.length; t += 3) {
    const a = [0, 1, 2].map((j) => p[idx[t] * 3 + j] - c[j])
    const b = [0, 1, 2].map((j) => p[idx[t + 1] * 3 + j] - c[j])
    const e = [0, 1, 2].map((j) => p[idx[t + 2] * 3 + j] - c[j])
    vol += a[0] * (b[1] * e[2] - b[2] * e[1]) - a[1] * (b[0] * e[2] - b[2] * e[0]) + a[2] * (b[0] * e[1] - b[1] * e[0])
  }
  return vol >= 0
}

/**
 * Guess a name for each part from where it sits (the body is the biggest;
 * the model stands with +Y up and faces +Z, as the AI makes them).
 */
function nameParts(grouping: PartGrouping, info: PieceShape[]): string[] {
  const { parts } = grouping
  const names = parts.map(() => 'Piece')
  names[0] = 'Body'
  const main = info[0]
  const height = main.max[1] - main.min[1] || 1
  const width = main.max[0] - main.min[0] || 1
  const depth = main.max[2] - main.min[2] || 1
  const order = [...parts].sort((a, b) => depthOf(parts, a.id) - depthOf(parts, b.id))
  for (const p of order) {
    if (p.id === 0 || p.area === 0) continue
    const c = info[p.id].center
    const par = info[p.parent]
    if (p.parent === 0) {
      if (c[1] > main.max[1] - 0.3 * height && p.area > 0.15 * parts[0].area) names[p.id] = 'Head'
      else if (c[1] < main.min[1] + 0.3 * height) names[p.id] = 'Leg'
      else if (c[2] < main.center[2] - 0.25 * depth && Math.abs(c[0] - main.center[0]) < 0.2 * width) names[p.id] = 'Tail'
      else if (Math.abs(c[0] - main.center[0]) > 0.25 * width) names[p.id] = 'Arm'
    } else if (names[p.parent] === 'Head') {
      if (c[1] > par.center[1] + 0.2 * (par.max[1] - par.min[1])) names[p.id] = 'Ear'
      else if (c[2] > par.center[2]) names[p.id] = 'Snout'
    }
  }
  return names
}

function depthOf(parts: PartGrouping['parts'], id: number): number {
  let d = 0
  for (let p = parts[id].parent; p >= 0; p = parts[p].parent) d++
  return d
}
