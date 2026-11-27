// Cut a mesh with flat horizontal planes and return each separate outline
// ("loop") on its own: its length, where it is, and how big it is.
//
// slice.ts gives the total length and the number of loops at a height. To split
// a toy into pieces (body, legs, ears) we also need to know WHICH loop is which,
// so we can follow each one from round to round.

import type { MeshData } from './slice'

export interface Loop {
  /** Outline length (the circumference of this part at this height). */
  length: number
  /** Center of the outline on the cutting plane. */
  cx: number
  cz: number
  /** Bounding box on the cutting plane. */
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/** All outlines where the plane at height `y` cuts the mesh, biggest first. */
export function crossSectionLoops(mesh: MeshData, y: number): Loop[] {
  return crossSections(mesh, [y])[0]
}

/**
 * Outlines at many heights at once. It goes over the triangles only once, so it
 * stays fast on the ~250k-triangle meshes the AI produces. `ys` must be ascending.
 *
 * Each crossing point is computed from the edge's lower end to its upper end,
 * so the two triangles that share an edge produce exactly the same numbers and
 * their segments join up reliably.
 */
export function crossSections(mesh: MeshData, ys: number[]): Loop[][] {
  const pos = mesh.positions
  const idx = mesh.index
  const triCount = idx ? idx.length / 3 : pos.length / 9
  const segs: number[][] = ys.map(() => []) // per height: x0, z0, x1, z1, ...
  const v = [0, 0, 0]
  const pt: number[] = []

  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) v[k] = idx ? idx[t * 3 + k] : t * 3 + k
    const y0 = pos[v[0] * 3 + 1], y1 = pos[v[1] * 3 + 1], y2 = pos[v[2] * 3 + 1]
    const lo = Math.min(y0, y1, y2)
    const hi = Math.max(y0, y1, y2)
    // Only visit the heights this triangle spans.
    for (let i = lowerBound(ys, lo); i < ys.length && ys[i] < hi; i++) {
      const y = ys[i]
      pt.length = 0
      for (let k = 0; k < 3; k++) {
        let a = v[k]
        let b = v[(k + 1) % 3]
        let ya = pos[a * 3 + 1]
        let yb = pos[b * 3 + 1]
        if (!((ya <= y && yb > y) || (yb <= y && ya > y))) continue
        if (ya > yb) {
          ;[a, b] = [b, a]
          ;[ya, yb] = [yb, ya]
        }
        const f = (y - ya) / (yb - ya)
        pt.push(pos[a * 3] + f * (pos[b * 3] - pos[a * 3]), pos[a * 3 + 2] + f * (pos[b * 3 + 2] - pos[a * 3 + 2]))
      }
      if (pt.length === 4) segs[i].push(pt[0], pt[1], pt[2], pt[3])
    }
  }
  return segs.map(groupSegments)
}

/** Index of the first entry in sorted `a` that is >= x. */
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

/** Join segments [x0, z0, x1, z1, ...] that share end points into loops. */
function groupSegments(seg: number[]): Loop[] {
  const ids = new Map<string, number>()
  const parent: number[] = []
  const id = (x: number, z: number) => {
    const key = `${x},${z}`
    let i = ids.get(key)
    if (i === undefined) {
      i = parent.length
      ids.set(key, i)
      parent.push(i)
    }
    return i
  }
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const n = seg.length / 4
  const segStart = new Int32Array(n)
  for (let s = 0; s < n; s++) {
    const p = id(seg[s * 4], seg[s * 4 + 1])
    const q = id(seg[s * 4 + 2], seg[s * 4 + 3])
    segStart[s] = p
    parent[find(p)] = find(q)
  }

  const loops = new Map<number, Loop & { wx: number; wz: number }>()
  for (let s = 0; s < n; s++) {
    const x0 = seg[s * 4], z0 = seg[s * 4 + 1], x1 = seg[s * 4 + 2], z1 = seg[s * 4 + 3]
    const len = Math.hypot(x1 - x0, z1 - z0)
    const root = find(segStart[s])
    let l = loops.get(root)
    if (!l) {
      l = { length: 0, cx: 0, cz: 0, wx: 0, wz: 0, minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity }
      loops.set(root, l)
    }
    l.length += len
    l.wx += (len * (x0 + x1)) / 2
    l.wz += (len * (z0 + z1)) / 2
    l.minX = Math.min(l.minX, x0, x1)
    l.maxX = Math.max(l.maxX, x0, x1)
    l.minZ = Math.min(l.minZ, z0, z1)
    l.maxZ = Math.max(l.maxZ, z0, z1)
  }
  return [...loops.values()]
    .map(({ wx, wz, ...l }) => ({ ...l, cx: l.length ? wx / l.length : l.minX, cz: l.length ? wz / l.length : l.minZ }))
    .sort((a, b) => b.length - a.length)
}

/** Do two loops' bounding boxes overlap (each grown by `margin`)? */
export function loopsOverlap(a: Loop, b: Loop, margin = 0): boolean {
  return a.minX - margin <= b.maxX && b.minX - margin <= a.maxX && a.minZ - margin <= b.maxZ && b.minZ - margin <= a.maxZ
}

/** Is loop `inner` entirely inside loop `outer`'s box (a hole or a hollow)? */
export function loopInside(inner: Loop, outer: Loop): boolean {
  return inner.minX > outer.minX && inner.maxX < outer.maxX && inner.minZ > outer.minZ && inner.maxZ < outer.maxZ
}
