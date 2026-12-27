// Find the simple round body inside a toy, and what sticks out of it.
//
// Used by the classic style (classic.ts). At every height, look out from the
// middle in all directions and take a middling distance as the body's radius:
// wings, arms and ears only show in some directions, so they don't count.
// Whatever then reaches clearly beyond that round body is a piece of its own,
// to be crocheted separately and sewn on.

import { triangleGroups } from './meshPrep'
import type { PartGrouping } from './parts'
import type { MeshData } from './slice'

/** Heights measured. */
const SLICES = 90
const ANGLES = 72
/** How many of the directions must hit something for there to be a body at that height (between two ears there isn't). */
const SEEN = 0.7
/** The body's radius is this far up the sorted distances. */
const MIDDLING = 0.42
/** The bottom and the top are cut off flat where they're thinner than this share of the body. (A flat bottom also sits better.) */
const NUB_BOTTOM = 0.33
const NUB_TOP = 0.15

/** A round body standing upright: its radius and middle at each height. */
export interface RoundBody {
  y: number[]
  r: number[]
  x: number[]
  z: number[]
}

/** The round body of a mesh, smoothed over `smooth` cm. Null if there isn't one. */
export function findRoundBody(mesh: MeshData, smooth: number): RoundBody | null {
  const p = mesh.positions
  const idx = mesh.index!
  let lo = Infinity, hi = -Infinity
  for (let i = 1; i < p.length; i += 3) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]) }
  const step = (hi - lo) / SLICES
  // Every slice as line segments (x0, z0, x1, z1).
  const slices: number[][] = Array.from({ length: SLICES }, () => [])
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]]
    const ys = v.map((i) => p[i * 3 + 1])
    const first = Math.max(0, Math.ceil((Math.min(...ys) - lo) / step - 0.5))
    for (let s = first; s < SLICES && lo + (s + 0.5) * step < Math.max(...ys); s++) {
      const y = lo + (s + 0.5) * step
      const cut: number[] = []
      for (let k = 0; k < 3; k++) {
        const a = k, b = (k + 1) % 3
        if ((ys[a] <= y) === (ys[b] <= y)) continue
        const f = (y - ys[a]) / (ys[b] - ys[a])
        cut.push(p[v[a] * 3] + f * (p[v[b] * 3] - p[v[a] * 3]), p[v[a] * 3 + 2] + f * (p[v[b] * 3 + 2] - p[v[a] * 3 + 2]))
      }
      if (cut.length === 4) slices[s].push(...cut)
    }
  }

  const body: RoundBody = { y: [], r: [], x: [], z: [] }
  slices.forEach((seg, s) => {
    const found = middleOf(seg)
    if (found) { body.y.push(lo + (s + 0.5) * step); body.r.push(found.r); body.x.push(found.x); body.z.push(found.z) }
  })
  if (body.y.length < 6) return null
  // Keep the longest unbroken stretch of heights.
  let best = [0, 0]
  for (let i = 0, from = 0; i <= body.y.length; i++)
    if (i === body.y.length || (i > 0 && body.y[i] - body.y[i - 1] > 2.5 * step)) {
      if (i - from > best[1] - best[0]) best = [from, i]
      from = i
    }
  for (const k of ['y', 'r', 'x', 'z'] as const) body[k] = body[k].slice(...best)

  // A thin nub at the bottom or the top (a bit of tail, the dip between two legs) isn't worth shaping: start flat there.
  const full = Math.max(...body.r)
  let a = 0, z = body.y.length
  while (a < z - 6 && body.r[a] < NUB_BOTTOM * full) a++
  while (z > a + 6 && body.r[z - 1] < NUB_TOP * full) z--
  for (const k of ['y', 'r', 'x', 'z'] as const) body[k] = body[k].slice(a, z)

  // Take out single odd heights, then smooth.
  const spread = Math.max(1, Math.round(smooth / step))
  body.r = body.r.map((_, i) => middle(around(body.r, i, spread)))
  for (const [k, width] of [['r', smooth], ['x', smooth * 1.3], ['z', smooth * 1.3]] as const) {
    const was = body[k]
    body[k] = was.map((_, i) => {
      let sum = 0, w = 0
      // Near the top and bottom, look the same way on both sides so the ends stay round.
      const room = Math.min(i, was.length - 1 - i)
      for (let j = i - room; j <= i + room; j++) {
        const g = Math.exp(-((((j - i) * step) / width) ** 2) / 2)
        sum += g * was[j]
        w += g
      }
      return sum / w
    })
  }
  return body
}

const middle = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1]
const around = (v: number[], i: number, n: number) => {
  const room = Math.min(n, i, v.length - 1 - i)
  return v.slice(i - room, i + room + 1)
}

/** The middle and the middling radius of one slice. */
function middleOf(seg: number[]): { x: number; z: number; r: number } | null {
  if (seg.length < 12) return null
  let x = 0, z = 0, w = 0
  for (let i = 0; i < seg.length; i += 4) {
    const l = Math.hypot(seg[i + 2] - seg[i], seg[i + 3] - seg[i + 1])
    x += (l * (seg[i] + seg[i + 2])) / 2
    z += (l * (seg[i + 1] + seg[i + 3])) / 2
    w += l
  }
  x /= w
  z /= w
  let r = 0
  for (let pass = 0; pass < 4; pass++) {
    const far = look(seg, x, z)
    const seen = far.filter((f) => f > 0)
    if (seen.length < SEEN * ANGLES) return null
    r = [...seen].sort((a, b) => a - b)[Math.floor(seen.length * MIDDLING)]
    // Move to the middle of the round part only: arms pull the middle their way.
    let sx = 0, sz = 0
    far.forEach((f, k) => {
      const a = (k / ANGLES) * Math.PI * 2
      const reach = f > 0 ? Math.min(f, r * 1.15) : r
      sx += reach * Math.cos(a)
      sz += reach * Math.sin(a)
    })
    x += (2 * sx) / ANGLES
    z += (2 * sz) / ANGLES
  }
  return { x, z, r }
}

/** How far the slice reaches from (x, z) in each direction (0 = nothing that way). */
function look(seg: number[], x: number, z: number): number[] {
  const far = new Array<number>(ANGLES).fill(0)
  for (let i = 0; i < seg.length; i += 4) {
    const ax = seg[i] - x, az = seg[i + 1] - z, bx = seg[i + 2] - x, bz = seg[i + 3] - z
    const from = Math.atan2(az, ax)
    let turn = Math.atan2(bz, bx) - from
    if (turn > Math.PI) turn -= 2 * Math.PI
    if (turn < -Math.PI) turn += 2 * Math.PI
    const unit = (2 * Math.PI) / ANGLES
    const [a0, a1] = turn > 0 ? [from, from + turn] : [from + turn, from]
    for (let k = Math.ceil(a0 / unit); k * unit <= a1; k++) {
      const c = Math.cos(k * unit), s = Math.sin(k * unit)
      const cross = c * (bz - az) - s * (bx - ax)
      if (Math.abs(cross) < 1e-12) continue
      const d = (ax * (bz - az) - az * (bx - ax)) / cross
      const at = ((k % ANGLES) + ANGLES) % ANGLES
      if (d > far[at]) far[at] = d
    }
  }
  return far
}

/** How far a point is outside the round body (negative: inside). */
export function outsideBy(b: RoundBody, px: number, py: number, pz: number): number {
  const n = b.y.length
  const step = b.y[1] - b.y[0]
  const at = Math.max(0, Math.min(n - 1, (py - b.y[0]) / step))
  const i = Math.min(n - 2, Math.floor(at)), f = at - i
  const mix = (v: number[]) => v[i] + f * (v[i + 1] - v[i])
  const out = Math.hypot(px - mix(b.x), pz - mix(b.z))
  const inside = py >= b.y[0] && py <= b.y[n - 1] && out <= mix(b.r)
  // Nearest point of the outline, seen from the side: up the middle, out, up the side, and back in.
  let best = Infinity
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const dx = x1 - x0, dy = y1 - y0
    const t = Math.max(0, Math.min(1, ((out - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(out - x0 - t * dx, py - y0 - t * dy))
  }
  line(0, b.y[0], b.r[0], b.y[0])
  for (let k = 0; k + 1 < n; k++) line(b.r[k], b.y[k], b.r[k + 1], b.y[k + 1])
  line(b.r[n - 1], b.y[n - 1], 0, b.y[n - 1])
  return inside ? -best : best
}

/**
 * Split a toy into its round body (part 0) and everything that sticks out of
 * it, each as a part sewn onto the body. `row` is the height of one round, cm.
 * The triangles of a `hat` (see findHat) are a part already.
 */
export function splitAtBody(placed: MeshData, b: RoundBody, row: number, hat?: Hat | null): PartGrouping {
  const p = placed.positions
  const idx = placed.index!
  const n = p.length / 3
  const faces = idx.length / 3
  const out = new Float64Array(n)
  const worn = new Uint8Array(n)
  if (hat) for (let t = 0; t < faces; t++) for (let k = 0; k < 3; k++) if (hat.faces[t] || p[idx[t * 3 + k] * 3 + 1] > hat.from) worn[idx[t * 3 + k]] = 1 // and whatever is hidden under it
  for (let v = 0; v < n; v++) out[v] = outsideBy(b, p[v * 3], p[v * 3 + 1], p[v * 3 + 2])

  // Join up the points beyond the body into bumps, highest first, like hills
  // rising out of water. Where two hills meet, they stay two if both stand
  // clearly above the saddle between them (two ears joined by a faint ridge).
  const floor = BUMP_FLOOR * row
  const near: number[][] = Array.from({ length: n }, () => [])
  for (let t = 0; t < faces; t++) {
    for (let k = 0; k < 3; k++) near[idx[t * 3 + k]].push(idx[t * 3 + ((k + 1) % 3)], idx[t * 3 + ((k + 2) % 3)])
  }
  const join = new Int32Array(n).fill(-1)
  const find = (x: number): number => { while (join[x] !== x) x = join[x] = join[join[x]]; return x }
  const order = Array.from({ length: n }, (_, v) => v).filter((v) => out[v] > floor && !worn[v]).sort((x, y) => out[y] - out[x])
  for (const v of order) {
    // The hills already next to this point. A hill is named after its top.
    const hills = [...new Set(near[v].filter((q) => join[q] >= 0).map(find))].sort((x, y) => out[y] - out[x])
    join[v] = hills.length ? hills[0] : v
    for (const h of hills.slice(1)) if (out[h] - out[v] < Math.max(SADDLE * row, SADDLE_SHARE * out[h])) join[h] = hills[0]
  }
  const bumps = new Map<number, { faces: number[]; area: number; peak: number }>()
  for (let t = 0; t < faces; t++) {
    const v = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
    if (!v.every((i) => join[i] >= 0)) continue
    const root = find(v[0])
    let bump = bumps.get(root)
    if (!bump) bumps.set(root, (bump = { faces: [], area: 0, peak: out[root] }))
    bump.faces.push(t)
    bump.area += triangleArea(p, v)
  }

  const parts: PartGrouping['parts'] = [{ id: 0, parent: -1, area: 0, cut: -1 }]
  const faceParts = new Int32Array(faces)
  let whole = 0
  for (let t = 0; t < faces; t++) whole += triangleArea(p, [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]])
  parts[0].area = whole
  if (hat) {
    let area = 0
    for (let t = 0; t < faces; t++) if (hat.faces[t]) { faceParts[t] = 1; area += triangleArea(p, [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]) }
    parts.push({ id: 1, parent: 0, area, cut: -1 })
    parts[0].area -= area
  }
  for (const bump of [...bumps.values()].sort((x, y) => y.area - x.area)) {
    if (bump.peak < BUMP_PEAK * row || bump.area < BUMP_AREA * row * row || bump.area > BUMP_SHARE * whole) continue
    const id = parts.length
    for (const t of bump.faces) faceParts[t] = id
    parts.push({ id, parent: 0, area: bump.area, cut: -1 })
    parts[0].area -= bump.area
  }
  return { parts, faceParts }
}

/** A hat is at least this share of the toy's surface... */
const HAT_AREA = 0.08
/** ...open nearly as wide as it gets (a head on a neck is much narrower where it joins)... */
const HAT_OPEN = 0.75
/** ...as wide as this share of the body at its widest (an ear isn't)... */
const HAT_WIDE = 0.55
/** ...and no more than this share of the toy's height (an octopus's head isn't). */
const HAT_TALL = 0.45

export interface Hat { /** 1 for each triangle of the hat. */ faces: Uint8Array; /** How low its edge comes, and where it ends, cm. */ from: number; top: number }

/**
 * Is the toy wearing a hat? Of the pieces found at the creases, that's one
 * that reaches the very top and is open at the bottom about as wide as it is.
 * A hat is as wide as the body, so it doesn't stand out from it like a limb.
 */
export function findHat(placed: MeshData, found: PartGrouping, body: RoundBody): Hat | null {
  const p = placed.positions
  const idx = placed.index!
  let whole = 0, top = -Infinity, low = Infinity
  for (const part of found.parts) whole += part.area
  for (let i = 1; i < p.length; i += 3) { top = Math.max(top, p[i]); low = Math.min(low, p[i]) }
  for (const part of found.parts) {
    if (part.id === 0 || part.parent !== 0 || part.area < HAT_AREA * whole) continue
    const mine = new Set<number>(), others = new Set<number>()
    for (let t = 0; t < found.faceParts.length; t++) for (let k = 0; k < 3; k++) (found.faceParts[t] === part.id ? mine : others).add(idx[t * 3 + k])
    const size = (points: number[]) => {
      const b = [Infinity, -Infinity, Infinity, -Infinity, -Infinity, Infinity]
      for (const v of points) {
        b[0] = Math.min(b[0], p[v * 3]); b[1] = Math.max(b[1], p[v * 3])
        b[2] = Math.min(b[2], p[v * 3 + 2]); b[3] = Math.max(b[3], p[v * 3 + 2]); b[4] = Math.max(b[4], p[v * 3 + 1]); b[5] = Math.min(b[5], p[v * 3 + 1])
      }
      return { wide: Math.min(b[1] - b[0], b[3] - b[2]), top: b[4], low: b[5] }
    }
    const all = size([...mine]), open = size([...mine].filter((v) => others.has(v)))
    if (all.top > top - 0.01 * (top - low) && all.top - open.low < HAT_TALL * (top - low) && open.wide > HAT_OPEN * all.wide && open.wide > HAT_WIDE * 2 * Math.max(...body.r))
      return { faces: Uint8Array.from(found.faceParts, (f) => (f === part.id ? 1 : 0)), from: open.low, top: all.top }
  }
  return null
}

/** The found parts that lie on the body instead of sticking out: most of their points are within a round or so of it. */
export function patchesOf(placed: MeshData, b: RoundBody, found: PartGrouping, row: number): Set<number> {
  const p = placed.positions
  const far: number[][] = found.parts.map(() => [])
  found.faceParts.forEach((f, t) => { const v = placed.index![t * 3]; if (f) far[f].push(outsideBy(b, p[v * 3], p[v * 3 + 1], p[v * 3 + 2])) })
  return new Set(found.parts.filter((x) => x.id && far[x.id].length && far[x.id].sort((m, n) => m - n)[Math.floor(far[x.id].length * 0.9)] < PATCH * row).map((x) => x.id))
}
const PATCH = 1.5

/** A hat measured like a little round body of its own, standing on its edge: sizes from the top down, and which way is up for it. */
export function measureHat(placed: MeshData, hat: Hat, smooth: number): { r: number[]; center: number[][]; up: number[] } | null {
  const p = placed.positions, idx = placed.index!
  const mine = new Set<number>(), others = new Set<number>()
  for (let t = 0; t < hat.faces.length; t++) for (let k = 0; k < 3; k++) (hat.faces[t] ? mine : others).add(idx[t * 3 + k])
  const edge = [...mine].filter((v) => others.has(v)).map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]])
  if (edge.length < 12) return null
  const c = [0, 1, 2].map((j) => edge.reduce((a, e) => a + e[j], 0) / edge.length)
  // Hats sit at a tilt: fit a plane through the edge (y = a x + b z) and stand the hat upright on it.
  let xx = 0, xz = 0, zz = 0, xy = 0, zy = 0
  for (const e of edge) { const [x, y, z] = e.map((v, j) => v - c[j]); xx += x * x; xz += x * z; zz += z * z; xy += x * y; zy += z * y }
  const det = xx * zz - xz * xz || 1
  let a = (xy * zz - zy * xz) / det, b = (zy * xx - xy * xz) / det
  const steep = Math.hypot(a, b)
  if (steep > MAX_TILT) { a *= MAX_TILT / steep; b *= MAX_TILT / steep }
  const unit = (v: number[]) => { const l = Math.hypot(...v); return v.map((x) => x / l) }
  const up = unit([-a, 1, -b])
  const right = unit([1, a, 0])
  const front = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]]
  const turned = new Float32Array(p.length)
  for (let i = 0; i < p.length; i += 3) {
    const d = [p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2]]
    ;[right, up, front].forEach((w, j) => { turned[i + j] = d[0] * w[0] + d[1] * w[1] + d[2] * w[2] })
  }
  const index: number[] = []
  for (let t = 0; t < hat.faces.length; t++) if (hat.faces[t]) index.push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2])
  // Only the hat's own points, or the rest of the toy would count for its height.
  const at = new Map([...mine].map((v, i) => [v, i]))
  const positions = new Float32Array(mine.size * 3)
  for (const [v, i] of at) positions.set(turned.subarray(v * 3, v * 3 + 3), i * 3)
  const round = findRoundBody({ positions, index: Uint32Array.from(index, (v) => at.get(v)!) }, smooth)
  if (!round) return null
  const center = round.y.map((y, i) => [0, 1, 2].map((j) => c[j] + round.x[i] * right[j] + y * up[j] + round.z[i] * front[j]))
  return { r: [...round.r].reverse(), center: center.reverse(), up }
}
const MAX_TILT = 0.6

/** Finish the body as a round head inside the hat: the model has only a ragged edge there. */
export function roundUnderHat(b: RoundBody, hat: Hat): RoundBody {
  const step = b.y[1] - b.y[0]
  const last = b.y.findLastIndex((y) => y <= hat.from)
  if (last < 6) return b
  const [y, r, x, z] = [b.y, b.r, b.x, b.z].map((v) => v.slice(0, last + 1))
  const tall = Math.min(r[last], 0.75 * (hat.top - y[last]))
  for (let up = step; up < tall; up += step) { y.push(b.y[last] + up); r.push(b.r[last] * Math.sqrt(1 - (up / tall) ** 2)); x.push(b.x[last]); z.push(b.z[last]) }
  return { y, r, x, z }
}

/** A bump starts this far outside the body, and must reach at least this far (in rounds). */
const BUMP_FLOOR = 0.4
const BUMP_PEAK = 1.5
/** Two hills are two pieces if both rise this far above where they meet (in rounds). */
const SADDLE = 1
/** ...and by this share of the lower one's height (toes on a foot don't). */
const SADDLE_SHARE = 0.3
/** Smallest bump worth making (in rounds squared), and the biggest share of the body one can be. */
const BUMP_AREA = 9
const BUMP_SHARE = 0.3

/**
 * Give stray triangles back to the body. A piece's triangles can include a
 * few that don't touch the rest of it; a piece must be one piece of fabric, or
 * its rounds can't be measured and it's left out.
 */
export function withoutStrays(placed: MeshData, grouping: PartGrouping): PartGrouping {
  const faceParts = Int32Array.from(grouping.faceParts)
  for (const part of grouping.parts) {
    if (part.id === 0) continue
    const faces: number[] = []
    faceParts.forEach((f, t) => { if (f === part.id) faces.push(t) })
    const group = triangleGroups(placed.index!, faces)
    const sizes: number[] = []
    for (const g of group) sizes[g] = (sizes[g] ?? 0) + 1
    const main = sizes.indexOf(Math.max(...sizes))
    faces.forEach((t, i) => { if (group[i] !== main) faceParts[t] = 0 })
  }
  return { parts: grouping.parts, faceParts }
}

function triangleArea(p: ArrayLike<number>, v: number[]): number {
  const [a, b, c] = v.map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]])
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  return Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2
}
