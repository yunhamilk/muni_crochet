// The "classic" way to write a pattern: the way most amigurumi designers do.
//
// partPattern.ts follows every bump of the 3D model, with taller stitches and
// increases placed one by one. That's faithful but hard to read. Here each
// piece is treated as a smooth, round form instead: single crochet only,
// increases and decreases spread evenly in sixes, every piece closed or open
// in one go, and the smaller pieces sewn on top.
//
// How: walk along the piece from the magic ring and note the middle and the
// size of the ring at every step. Smooth both. That gives the outline of a
// round form (like a vase on a potter's wheel, but the middle may bend, as in
// a curved arm). Step along that outline one row at a time, and turn each size
// into a stitch count.
//
// The rings handed back are true circles of the size the stitches will really
// make, so a 3D view drawn from them shows the toy this pattern gives, not the
// model it came from.

import { chartRounds, traceRings, type Ring } from './chart'
import { circle, ringAxis, ringCenter } from './followAlong'
import { nameParts, pieceShape, pieceShapes, roundsField, type PieceShape } from './partPattern'
import type { PartGrouping } from './parts'
import { closeOff, DEFAULT_GAUGE, type Gauge, type PatternPiece, type PatternResult } from './pieces'
import { findHat, findRoundBody, measureHat, outsideBy, patchesOf, roundUnderHat, splitAtBody, withoutStrays, type RoundBody } from './roundBody'
import type { MeshData } from './slice'
import { MAGIC_RING } from './stitches'

const TAU = Math.PI * 2
/** Rings measured along each piece. */
const STEPS = 90
/** Bumps shorter than about this many rows are smoothed away. */
const SMOOTH_ROWS = 1.6
/** Pieces with fewer rounds than this aren't worth making. */
const MIN_ROUNDS = 2
/** ...and one that never gets past 6 stitches needs to be a proper cord (a thin tail). */
const CORD = 5
/** Twins sit at about the same height (share of the toy's height). */
const LEVEL = 0.12
/** A dip or bulge of one step that lasts no longer than this many rounds is a wobble. */
const WOBBLE = 4
/** ...unless the size really changes by this many stitches there. */
const WOBBLE_STITCHES = 3.6
/** A piece this much thinner than it is wide is worked as a tube and flattened. */
const FLAT = 0.62
/** A round dish this shallow for its width, on a torso under a head, is its hip (see classicPattern). */
const HIPS = 0.4

/** The outline of a piece as a round form: the ring at each distance `s` along the fabric. */
interface Outline {
  s: number[]
  /** Distance round the ring, cm. */
  around: number[]
  center: number[][]
  axis: number[][]
  /** Which way the seam (the back) is. */
  seam: number[]
  closed: boolean
  /** A flat piece (an ear, a wing): how thick it is for its width, and which way it's wide at each step. */
  flat?: { ratio: number; wide: number[][] }
}

/** The main body, from its round form. */
// The axis points out of the magic ring (down, as a body starts at the bottom), so the rounds go the
// way a right-handed crocheter works: counterclockwise with the magic ring towards you.
function bodyOutline(b: RoundBody): Outline {
  const last = b.y.length - 1
  const at = (i: number) => [b.x[i], b.y[i], b.z[i]]
  // Flat across the bottom and the top, from the middle out to the side.
  const around = [0, ...b.r.map((r) => r * TAU), 0]
  const center = [at(0), ...b.y.map((_, i) => at(i)), at(last)]
  const s = [0]
  for (let i = 1; i < around.length; i++) s.push(s[i - 1] + Math.hypot(dist(center[i], center[i - 1]), (around[i] - around[i - 1]) / TAU))
  return { s, around, center, axis: center.map(() => [0, -1, 0]), seam: [0, 0, -1], closed: true }
}

/** A form on a straight axis, from its sizes (cm round) at each of `center`, magic ring first. */
function roundForm(around: number[], center: number[][], up: number[]): Outline {
  const s = [0]
  for (let i = 1; i < around.length; i++) s.push(s[i - 1] + Math.hypot(dist(center[i], center[i - 1]), (around[i] - around[i - 1]) / TAU))
  return { s, around, center, axis: center.map(() => up), seam: [0, 0, -1], closed: false }
}

/** A hat, made from the top down and open at the bottom, and the bobble on it if it has one. */
function hatOutlines({ r, center, up }: NonNullable<ReturnType<typeof measureHat>>): { hat: Outline; bobble?: Outline } {
  const step = dist(center[0], center[1])
  const full = Math.max(...r)
  // Under a bobble the sides go straight down for a moment, and then the hat spreads out. (Slopes are measured over a few steps.)
  const n = Math.max(2, Math.round(r.length / 25))
  const slope = (i: number) => (r[Math.min(r.length - 1, i + n)] - r[Math.max(0, i - n)]) / ((Math.min(r.length - 1, i + n) - Math.max(0, i - n)) * step)
  let neck = -1
  for (let i = n; i < r.length * 0.6; i++) if (r[i] < BOBBLE_WIDE * full && slope(i) < 0.35 && (neck < 0 || slope(i) < slope(neck))) neck = i
  if (neck > 0 && !r.some((_, i) => i > neck && i < r.length * 0.8 && slope(i) > 0.7)) neck = -1
  if (neck < 0) return { hat: roundForm([0, ...r.map((x) => x * TAU)], [center[0], ...center], up) }
  // Flat on top, under the bobble, from the middle out.
  const hat = roundForm([0, ...r.slice(neck).map((x) => x * TAU)], [center[neck], ...center.slice(neck)], up)
  // The model shows little more than half a ball. Make most of a ball, sitting on the hat.
  const size = 0.88 * Math.max(...r.slice(0, neck + 1))
  const angles = Array.from({ length: 24 }, (_, i) => (i / 23) * BOBBLE_TURN)
  const above = (a: number) => size * (Math.cos(a) - Math.cos(BOBBLE_TURN)) - 0.15 * size
  return { hat, bobble: roundForm(angles.map((a) => Math.sin(a) * size * TAU), angles.map((a) => center[neck].map((x, j) => x + up[j] * above(a))), up) }
}
/** A bobble is narrower than this share of the hat. */
const BOBBLE_WIDE = 0.6
/** How far round the ball goes before it's sewn on (half a turn would close it). */
const BOBBLE_TURN = 2.5

function outlineOf(shape: PieceShape, rowHeight: number): Outline | null {
  if (shape.realPoints === 0) return null
  const { topo, walk, d, end, total, seam, outward } = roundsField(shape)
  if (!(total > 0)) return null
  // Near where it's sewn on the rings bend to follow the cut, so stop measuring there and carry on straight.
  let reach = total
  if (shape.hasOpenEnd) {
    let near = Infinity
    for (const v of shape.openEdge) near = Math.min(near, walk[v])
    reach = Math.max(0.5 * total, Math.min(total * 0.97, near))
  }
  const levels = Array.from({ length: STEPS }, (_, i) => ((i + 0.5) / STEPS) * reach)
  const rings = traceRings(topo, d, levels, seam, outward, shape.realPoints).filter((r): r is Ring => !!r && r.points.length >= 9)
  if (rings.length < 4) return null

  const flat = flatness(rings)
  const p = topo.positions
  const at = (v: number) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]
  const axes = rings.map(ringAxis)
  let around = rings.map((r) => r.length)
  let center: number[][] = rings.map(ringCenter)
  // The magic ring, and the far end of a closed piece, are points.
  around.unshift(0)
  center.unshift(at(shape.start))
  axes.unshift(axes[0])
  if (!shape.hasOpenEnd) {
    around.push(0)
    center.push(at(end[0]))
    axes.push(axes[axes.length - 1])
  } else {
    // Carry on to the cut at the same size.
    const c = [0, 0, 0]
    for (const v of shape.openEdge) for (let j = 0; j < 3; j++) c[j] += p[v * 3 + j] / shape.openEdge.length
    around.push(around[around.length - 1])
    center.push(c)
    axes.push(axes[axes.length - 1])
  }

  const along = (r: number[], c: number[][]) => {
    const s = [0]
    for (let i = 1; i < r.length; i++)
      s.push(s[i - 1] + Math.hypot(dist(c[i], c[i - 1]), (r[i] - r[i - 1]) / TAU))
    return s
  }
  // Smooth twice: measuring along a bumpy line makes it too long, so measure again after the first pass.
  for (let pass = 0; pass < 2; pass++) {
    const s = along(around, center)
    const width = SMOOTH_ROWS * rowHeight
    const ends = (i: number) => i === 0 || (!shape.hasOpenEnd && i === around.length - 1)
    const mix = (values: number[]) => values.map((v, i) => {
      if (ends(i)) return v
      let sum = 0, w = 0
      // Close to a tip, smooth less and look only as far as the tip on both sides, so round ends stay round.
      const room = Math.min(s[i], shape.hasOpenEnd ? Infinity : s[s.length - 1] - s[i])
      const near = Math.max(1e-6, Math.min(width, room * 0.4))
      for (let j = 0; j < values.length; j++) if (Math.abs(s[j] - s[i]) <= room + 1e-9) {
        const weight = Math.exp(-(((s[i] - s[j]) / near) ** 2) / 2)
        sum += weight * values[j]
        w += weight
      }
      return sum / w
    })
    const axisNow = [0, 1, 2].map((j) => mix(center.map((c) => c[j])))
    around = mix(around)
    center = center.map((_, i) => axisNow.map((c) => c[i]))
    const tilt = [0, 1, 2].map((j) => mix(axes.map((a) => a[j])))
    axes.forEach((a, i) => { for (let j = 0; j < 3; j++) a[j] = tilt[j][i] })
  }
  const wide = flat && center.map((_, i) => flat.wide[Math.max(0, Math.min(rings.length - 1, i - 1))])
  return { s: along(around, center), around, center, axis: axes, seam, closed: !shape.hasOpenEnd, ...(flat && wide ? { flat: { ratio: flat.ratio, wide } } : {}) }
}

/** Is the piece flat? Looks at how much thinner than wide its rings are. */
function flatness(rings: Ring[]): { ratio: number; wide: number[][] } | null {
  const ratios: number[] = []
  const wide: number[][] = []
  for (const r of rings) {
    const c = ringCenter(r)
    // The widest direction: the farthest point from the middle, then how thick it is across that.
    let far = [0, 0, 0], d = 0
    for (let i = 0; i < r.points.length; i += 3) {
      const v = [r.points[i] - c[0], r.points[i + 1] - c[1], r.points[i + 2] - c[2]]
      const l = Math.hypot(...v)
      if (l > d) { d = l; far = v }
    }
    far = far.map((x) => x / (d || 1))
    const a = ringAxis(r)
    const across = [a[1] * far[2] - a[2] * far[1], a[2] * far[0] - a[0] * far[2], a[0] * far[1] - a[1] * far[0]]
    let thick = 0
    for (let i = 0; i < r.points.length; i += 3) thick = Math.max(thick, Math.abs([0, 1, 2].reduce((s, j) => s + (r.points[i + j] - c[j]) * across[j], 0)))
    ratios.push(thick / (d || 1))
    const prev = wide[wide.length - 1]
    if (prev && prev.reduce((s, x, j) => s + x * far[j], 0) < 0) far = far.map((x) => -x)
    // Turn slowly, so the piece doesn't twist.
    wide.push(prev ? prev.map((x, j) => 0.8 * x + 0.2 * far[j]) : far)
  }
  const mid = ratios.slice(Math.floor(ratios.length / 3)).sort((x, y) => x - y)
  const ratio = mid[mid.length >> 1]
  return ratio < FLAT ? { ratio: Math.max(0.3, ratio), wide } : null
}

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Where distance `x` falls: the index before it and how far on to the next (0 to 1). */
function find(s: number[], x: number): [number, number] {
  let i = 0
  while (i < s.length - 2 && s[i + 1] < x) i++
  return [i, Math.max(0, Math.min(1, (x - s[i]) / (s[i + 1] - s[i] || 1)))]
}
const mixAt = (v: number[], [i, f]: [number, number]) => v[i] + f * (v[i + 1] - v[i])

function countsOf(o: Outline, gauge: Gauge): number[] {
  const total = o.s[o.s.length - 1]
  // A closed piece ends one row short of its far end, where the last stitches are pulled shut.
  const rounds = Math.max(1, Math.round(total / gauge.rowHeight) - (o.closed ? 1 : 0))
  const gap = total / (rounds + (o.closed ? 1 : 0))
  const wanted = Array.from({ length: rounds }, (_, k) => mixAt(o.around, find(o.s, (k + 1) * gap)) / gauge.stitchWidth)
  return evenCounts(wanted, o.closed)
}

/**
 * Stitch counts in sixes that follow the wanted sizes: at most 6 more or
 * fewer each round, changing only when the size has clearly moved on, and
 * without one-step wobbles.
 */
export function evenCounts(wanted: number[], closed: boolean): number[] {
  const out: number[] = []
  for (const w of wanted) {
    const prev = out[out.length - 1]
    if (prev === undefined) {
      out.push(MAGIC_RING)
      continue
    }
    // Change once the size is most of the way to the next six.
    const step = w - prev > 3.2 ? 6 : prev - w > 3.2 ? -6 : 0
    out.push(Math.max(MAGIC_RING, prev + step))
  }
  // Flatten short one-step bulges and dips (12 12 18 18 12 becomes 12 12 12 12 12).
  for (let again = true; again; ) {
    again = false
    for (let i = 1; i < out.length; ) {
      let j = i
      while (j + 1 < out.length && out[j + 1] === out[i]) j++
      const before = out[i - 1], after = out[j + 1]
      // How far the size really moves there, in stitches: a true bulge (the middle of a ball) stays.
      const real = Math.abs(wanted.slice(i, j + 1).reduce((a, b) => a + b, 0) / (j - i + 1) - before)
      if (after !== undefined && before === after && j - i + 1 <= WOBBLE && real < WOBBLE_STITCHES) {
        for (let k = i; k <= j; k++) out[k] = before
        again = true
      }
      i = j + 1
    }
  }
  return closed ? closeOff(out, 6) : out
}

/** Left and right ears are never exactly alike in a model; close enough is worked as "make 2". */
function twins(a: number[], b: number[]): boolean {
  return Math.abs(a.length - b.length) <= Math.max(1, 0.2 * a.length) && Math.abs(Math.max(...a) - Math.max(...b)) <= 6
}

/** The circles a piece's rounds really make, along its outline. */
function ringsOf(o: Outline, counts: number[], gauge: Gauge): Ring[] {
  const total = o.s[o.s.length - 1]
  const gap = total / (counts.length + (o.closed ? 1 : 0))
  return counts.map((_, k) => {
    const at = find(o.s, (k + 1) * gap)
    const pick = (v: number[][]) => [0, 1, 2].map((j) => mixAt(v.map((x) => x[j]), at))
    // Stuffed fabric stretches evenly, so it doesn't step in and out with every 6 stitches: blend the neighbors.
    let around = 0, w = 0
    for (let j = Math.max(0, k - 4); j <= Math.min(counts.length - 1, k + 4); j++) {
      // At the ends only look as far as the end on both sides.
      if (Math.abs(j - k) > Math.min(k, o.closed ? counts.length - 1 - k : 4)) continue
      const g = Math.exp(-(((j - k) / 2) ** 2) / 2)
      around += g * counts[j] * gauge.stitchWidth
      w += g
    }
    const r = around / w / TAU
    const ring = circle(pick(o.center), pick(o.axis), o.seam, r)
    return o.flat ? squash(ring, pick(o.center), pick(o.axis), pick(o.flat.wide), o.flat.ratio) : ring
  })
}

/** Press a circle into an oval as far round, `ratio` as thick as it is wide. */
function squash(ring: Ring, c: number[], axis: number[], wide: number[], ratio: number): Ring {
  const l = Math.hypot(...axis)
  const a = axis.map((x) => x / l)
  const along = wide.reduce((s, x, j) => s + x * a[j], 0)
  let w = wide.map((x, j) => x - along * a[j])
  const wl = Math.hypot(...w) || 1
  w = w.map((x) => x / wl)
  const t = [a[1] * w[2] - a[2] * w[1], a[2] * w[0] - a[0] * w[2], a[0] * w[1] - a[1] * w[0]]
  const raw: number[] = []
  for (let i = 0; i < ring.points.length; i += 3) {
    const v = [0, 1, 2].map((j) => ring.points[i + j] - c[j])
    const x = v.reduce((s, q, j) => s + q * w[j], 0), y = v.reduce((s, q, j) => s + q * t[j], 0)
    for (let j = 0; j < 3; j++) raw.push(x * w[j] + y * ratio * t[j])
  }
  const measure = (p: number[]) => {
    const cum = [0]
    const n = p.length / 3
    for (let i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(...[0, 1, 2].map((j) => p[(i % n) * 3 + j] - p[(i - 1) * 3 + j])))
    return cum
  }
  const k = ring.length / measure(raw)[raw.length / 3]
  const points = raw.map((x, i) => c[i % 3] + x * k)
  const cum = measure(points)
  return { points, cum: cum.slice(0, -1), length: cum[cum.length - 1], closed: true }
}

/** A dish much wider than it is deep (a wing lying against the body): no use stuffing it. */
function shallow(o: Outline, share = 0.5): boolean {
  return dist(o.center[0], o.center[o.center.length - 1]) < share * (Math.max(...o.around) / TAU)
}

/** Slide a sewn-on piece along itself until its open end sits on the round body. */
function settle(o: Outline, b: RoundBody, row: number) {
  const n = o.center.length
  const end = o.center[n - 1]
  const before = o.center[Math.floor(n * 0.6)]
  const way = end.map((x, j) => x - before[j])
  const l = Math.hypot(...way)
  if (l < 1e-6) return
  // Half a round inside the body, so there's no gap. At most a few rounds: a piece that's further off stays put.
  let by = 0
  while (by < 5 * row && outsideBy(b, end[0] + (way[0] / l) * by, end[1] + (way[1] / l) * by, end[2] + (way[2] / l) * by) > -0.5 * row) by += 0.1 * row
  // Its line may miss the body (a floppy ear): then go straight for the middle of it.
  if (by >= 5 * row) {
    const near = b.y.reduce((m, y, i) => (Math.abs(y - end[1]) < Math.abs(b.y[m] - end[1]) ? i : m), 0)
    const to = [b.x[near] - end[0], b.y[near] - end[1], b.z[near] - end[2]]
    const far = Math.hypot(...to) || 1
    to.forEach((x, j) => { way[j] = (x / far) * l })
    by = Math.max(0, Math.min(5 * row - 1e-6, outsideBy(b, end[0], end[1], end[2]) + 0.5 * row))
  }
  if (by < 5 * row) o.center = o.center.map((c) => c.map((x, j) => x + (way[j] / l) * by))
}

/** The pattern for a model stood up and sized in cm (`placed`), Finds its own pieces; `found` (split at the creases) is only used if the toy has no round body. */
export function classicPattern(placed: MeshData, found: PartGrouping, gauge: Gauge = DEFAULT_GAUGE): PatternResult {
  const row = gauge.rowHeight
  // The body is measured with the limbs found so far taken off, so they don't make it fatter.
  const measureBody = (faceParts: Int32Array | number[]) => findRoundBody(pieceShape(placed, faceParts as Int32Array, 0, -1, found.parts.length).mesh, SMOOTH_ROWS * row)
  // A head on a torso: both make the body (see trunkOf). Toys like that are handled a little differently below.
  const trunk = trunkOf(found)
  const headOnTorso = trunk.size > 1
  const asBody = (extra: Set<number>) => found.faceParts.map((f) => (trunk.has(f) || extra.has(f) ? 0 : f))
  let bare = measureBody(asBody(new Set()))
  // Some of those "limbs" are only patches of the body's own surface. Put them back and measure again.
  // (Only done for a toy with a hat so far: there they bite into the head.)
  const patches = bare && findHat(placed, found, bare) ? patchesOf(placed, bare, found, row) : new Set<number>()
  if (patches.size) bare = measureBody(asBody(patches)) ?? bare
  const hat = bare && findHat(placed, found, bare)
  const body = bare && hat ? roundUnderHat(bare, hat) : bare
  // For a head on a torso, stray triangles go back to the body. (Doing it for every toy would change
  // patterns already made, so it waits for a check of its own: decision 42 in docs/product/decisions.md.)
  const split = body && splitAtBody(placed, body, row, hat)
  const grouping = !split ? found : headOnTorso ? withoutStrays(placed, split) : split
  // Each limb is cut out as if it were the only one, so where two touch, both still end at the body.
  const shapes = !body ? pieceShapes(placed, grouping) : grouping.parts.map((p) => p.id === 0 ? pieceShape(placed, grouping.faceParts, 0, -1, grouping.parts.length)
    : pieceShape(placed, grouping.faceParts.map((f) => (f === p.id ? 1 : 0)), 1, 0, 2))
  const { parts } = grouping
  const names = nameParts(grouping, shapes)
  // A hat is its own small round form, and its bobble a piece on top of that.
  const worn = new Map<number, Outline>()
  const measured = hat && measureHat(placed, hat, 0.7 * row)
  if (measured) {
    const { hat: brim, bobble } = hatOutlines(measured)
    names[HAT] = 'Hat'
    worn.set(HAT, brim)
    if (bobble) {
      worn.set(parts.length, bobble)
      names.push('Bobble')
      shapes.push({ ...shapes[HAT], center: bobble.center[0] as PieceShape['center'] })
      parts.push({ id: parts.length, parent: HAT, area: parts[HAT].area / 10, cut: -1 })
    }
  }
  type Made = { parts: number[]; counts: number[]; open: boolean }
  const outlines = new Map<number, Outline>()
  const made: Made[] = []
  let dropped = 0
  const low = Math.min(...shapes.map((s) => s.min[1]))
  const tall = Math.max(...shapes.map((s) => s.max[1])) - low
  for (const p of parts) {
    if (p.area === 0) continue
    const o = worn.get(p.id) ?? (p.id === 0 && body ? bodyOutline(body) : outlineOf(shapes[p.id], row))
    if (o && body && p.parent === 0 && !worn.has(p.id)) settle(o, body, row)
    const counts = o ? countsOf(o, gauge) : []
    // A shallow dish on the front is the bulge of a face, not a part: the round body stands in for it.
    // So are the hips of a torso under a head: a torso is flatter than round, so they stand out from the
    // round body as low, round dishes. (A wing is a dish too, but a flat one.)
    if (o && p.id !== 0 && !worn.has(p.id) && ((shallow(o, 0.85) && onFront(shapes, p.id, low, tall)) || (headOnTorso && !o.flat && shallow(o, HIPS)))) continue
    if (!o || counts.length < MIN_ROUNDS || (Math.max(0, ...counts) < 12 && counts.length < CORD)) {
      dropped++
      continue
    }
    outlines.set(p.id, o)
    // Matching pieces (left and right ear) are written once, "make 2".
    const pair = made.find((m) => m.parts.length === 1 && mirrored(shapes, m.parts[0], p.id, tall) && names[m.parts[0]] === names[p.id] && Math.min(m.counts.length, counts.length) > 0.35 * Math.max(m.counts.length, counts.length))
    if (pair) {
      // Left and right of the same thing: a maker expects them to match, so both get the bigger one's rounds.
      const other = pair.parts[0]
      const bigger = total(counts) > total(pair.counts) ? { o, counts, id: p.id } : { o: outlines.get(other)!, counts: pair.counts, id: other }
      const smaller = bigger.id === p.id ? other : p.id
      if (length(outlines.get(smaller)!) < 0.6 * length(bigger.o)) outlines.set(smaller, flipped(bigger.o, shapes[0].center[0]))
      pair.counts = bigger.counts
      pair.parts.push(p.id)
      continue
    }
    const twin = made.find((m) => m.parts[0] !== 0 && p.id !== 0 && names[m.parts[0]] === names[p.id] && parts[m.parts[0]].parent === p.parent && Math.abs(shapes[m.parts[0]].center[1] - shapes[p.id].center[1]) < LEVEL * tall && twins(m.counts, counts))
    if (twin) twin.parts.push(p.id)
    else made.push({ parts: [p.id], counts, open: !o.closed })
  }
  // The body first (everything is sewn to it, by its rounds), then the biggest jobs. Pieces of the same name stay together.
  const size = (m: Made) => total(m.counts) * m.parts.length
  const family = (m: Made) => Math.max(...made.filter((x) => names[x.parts[0]] === names[m.parts[0]]).map(size))
  made.sort((a, b) => (a.parts[0] === 0 ? -1 : b.parts[0] === 0 ? 1 : family(b) - family(a) || names[a.parts[0]].localeCompare(names[b.parts[0]]) || size(b) - size(a)))

  const isFlat = (m: Made) => m.open && !worn.has(m.parts[0]) && (!!outlines.get(m.parts[0])!.flat || shallow(outlines.get(m.parts[0])!))
  const ringsFor = new Map<number, Ring[]>()
  for (const m of made) for (const id of m.parts) ringsFor.set(id, ringsOf(outlines.get(id)!, m.counts, gauge))

  // One piece in the middle of the front, above the feet, is a snout (or a beak), whatever it was guessed to be.
  for (const m of made) if (m.parts.length === 1 && m.parts[0] !== 0 && !worn.has(m.parts[0]) && onFront(shapes, m.parts[0], low, tall)) names[m.parts[0]] = 'Snout'

  const uses: Record<string, number> = {}
  for (const m of made) uses[names[m.parts[0]]] = (uses[names[m.parts[0]]] ?? 0) + 1
  const seen: Record<string, number> = {}
  const pieces = made.map((m): PatternPiece => {
    const base = names[m.parts[0]]
    seen[base] = (seen[base] ?? 0) + 1
    const parent = parts[m.parts[0]].parent
    const sew = worn.has(m.parts[0]) ? wear(base, outlines.get(HAT), ringsFor.get(0)) : m.open && ringsFor.has(parent) ? sewOn(m.parts.map((id) => outlines.get(id)!), ringsFor.get(parent)!, made.find((x) => x.parts.includes(parent))!.counts, names[parent].toLowerCase(), m.counts[m.counts.length - 1], outlines.get(m.parts[0])!.flat ? 'flat' : shallow(outlines.get(m.parts[0])!) ? 'dish' : 'round', gauge) : undefined
    const copies = m.parts.map((id) => ringsFor.get(id)!)
    return {
      name: uses[base] > 1 ? `${base} ${seen[base]}` : base,
      counts: m.counts,
      chart: chartRounds(m.counts, [], gauge.stitchWidth, gauge.rowHeight),
      rings: copies[0], copies,
      ...(m.parts.length > 1 ? { note: `make ${m.parts.length}` } : {}),
      ...(m.open ? { open: true } : {}),
      ...(sew ? { sew: sew.text, sewAt: sew.at } : {}),
      ...(isFlat(m) ? { flat: true } : {}),
    }
  })
  const warnings = dropped ? [`${dropped} tiny piece${dropped > 1 ? 's were' : ' was'} too small to crochet and left out.`] : []
  return { pieces, warnings, maxLoops: parts.length }
}

/**
 * The parts that make up the body. Part 0 of `found` is where its cuts
 * started, which is usually the body. But when the head comes out as part 0,
 * the torso it sits on is a bigger part joined to it: then the two together
 * are the body, worked as one piece from the bottom up.
 */
function trunkOf(found: PartGrouping): Set<number> {
  const trunk = new Set([0])
  for (const p of found.parts) if (p.parent === 0 && p.area > found.parts[0].area) trunk.add(p.id)
  return trunk
}

/** A hat is always the first part after the body (splitAtBody). */
const HAT = 1
/** How a hat and its bobble go on. */
function wear(name: string, hat: Outline | undefined, body: Ring[] | undefined): { text: string; at: number } | undefined {
  if (!hat || !body) return undefined
  const edge = hat.center[hat.center.length - 1][1]
  const heights = body.map((r) => ringCenter(r)[1])
  const at = heights.reduce((m, y, i) => (Math.abs(y - edge) < Math.abs(heights[m] - edge) ? i : m), 0) + 1
  return name === 'Bobble' ? { at: at + 1, text: 'Sew it to the top of the hat, over the magic ring.' }
    : { at, text: `Pull it down over the top of the head until the edge is at about round ${at}. Tilt it like the picture, then sew all round the edge.` }
}

/** The same outline on the other side of the toy. */
function flipped(o: Outline, middle: number): Outline {
  const point = (c: number[]) => [2 * middle - c[0], c[1], c[2]]
  const way = (v: number[]) => [-v[0], v[1], v[2]]
  return { ...o, center: o.center.map(point), axis: o.axis.map(way), seam: way(o.seam), ...(o.flat ? { flat: { ratio: o.flat.ratio, wide: o.flat.wide.map(way) } } : {}) }
}
const total = (counts: number[]) => counts.reduce((a, b) => a + b, 0)
const length = (o: Outline) => o.s[o.s.length - 1]

/** Are two parts left and right of each other? */
function mirrored(shapes: PieceShape[], a: number, b: number, tall: number): boolean {
  if (a === 0 || b === 0) return false
  const [p, q, m] = [shapes[a].center, shapes[b].center, shapes[0].center[0]]
  return (p[0] - m) * (q[0] - m) < 0 && Math.abs(p[0] + q[0] - 2 * m) < 0.2 * tall && Math.abs(p[1] - q[1]) < 0.15 * tall && Math.abs(p[2] - q[2]) < 0.2 * tall
}

/** Is a part in the middle of the front, above the feet? */
function onFront(shapes: PieceShape[], id: number, low: number, tall: number): boolean {
  const c = shapes[id].center, b = shapes[0].center
  return c[2] - b[2] > 1.2 * Math.abs(c[0] - b[0]) && c[1] - low > 0.4 * tall
}

/**
 * Where a piece goes, the way a maker can find it: the round its middle sits
 * on, and how many stitches round from the middle of the front. Rounds start
 * at the middle of the back, so the front is half a round from the marker.
 */
function sewOn(copies: Outline[], parent: Ring[], counts: number[], onto: string, edge: number, shape: 'flat' | 'dish' | 'round', gauge: Gauge): { text: string; at: number } {
  const centers = parent.map(ringCenter)
  const places = copies.map((o) => {
    const end = o.center[o.center.length - 1]
    let round = 0, near = Infinity
    centers.forEach((c, k) => {
      const out = Math.hypot(end[0] - c[0], end[2] - c[2]) - parent[k].length / TAU
      const d = Math.hypot(end[1] - c[1], out)
      if (d < near) { near = d; round = k }
    })
    const c = centers[round]
    // 0 = the middle of the front, half a turn = the middle of the back; + is to the right as you look at it.
    const turn = Math.atan2(end[0] - c[0], end[2] - c[2]) / TAU
    return { round: round + 1, turn, stitches: Math.round(Math.abs(turn) * counts[round]) }
  })
  // How many rounds its open edge covers: pressed flat it's half as wide as it is round.
  const tall = ((edge * gauge.stitchWidth) / (shape === 'flat' ? 2 : Math.PI)) / gauge.rowHeight
  const reach = (round: number) => [Math.max(1, Math.round(round - tall / 2)), Math.min(counts.length, Math.round(round + tall / 2))]
  const side = (turn: number) => (turn < 0 ? 'left' : 'right')
  const spot = (p: (typeof places)[number]) =>
    Math.abs(p.turn) < 0.04 ? 'in the middle of the front' : Math.abs(p.turn) > 0.46 ? 'in the middle of the back' : `${p.stitches} stitches to the ${side(p.turn)} of the middle of the front`
  const at = Math.min(...places.map((p) => p.round))
  const how = shape === 'dish' ? `Lay the open side against the ${onto} and sew all round the edge` : shape === 'flat' ? `Press it flat and sew the open edge onto the ${onto}` : `Sew onto the ${onto}`
  const [a, b] = places
  if (places.length === 2 && a.turn * b.turn < 0 && Math.abs(a.round - b.round) <= 6) {
    const round = Math.round((a.round + b.round) / 2)
    const [from, to] = reach(round)
    const apart = Math.round(((Math.abs(a.turn) + Math.abs(b.turn)) / 2) * counts[round - 1])
    return { at, text: `${how}, one on each side: centre on round ${round} (the edge reaches from about ${from} to ${to}), ${apart} stitches from the middle of the front.` }
  }
  const each = places.map((p) => { const [from, to] = reach(p.round); return `centre on round ${p.round} (the edge reaches from about ${from} to ${to}), ${spot(p)}` })
  return { at, text: `${how}: ${each.join('; and ')}.` }
}
