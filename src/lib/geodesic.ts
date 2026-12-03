// Distances measured ON the surface of a model, the way an ant would walk
// ("geodesic" distance), rather than straight through the air.
//
// This matches how crochet grows: every round sits one row-height further from
// the magic ring, measured along the fabric. So the rings of equal surface
// distance from a start point are exactly where the rounds go, whichever way
// the piece points (a leg pointing down, an arm pointing sideways...).

import type { MeshData } from './slice'

/** Who is next to whom in a triangle mesh, ready for distance calculations. */
export interface Topology {
  positions: Float64Array
  index: Uint32Array
  vertexCount: number
  /** Neighbors of vertex v are adjVert[adjStart[v] .. adjStart[v + 1]). */
  adjStart: Int32Array
  adjVert: Int32Array
  adjLen: Float64Array
}

export function buildTopology(mesh: MeshData): Topology {
  const positions = Float64Array.from(mesh.positions)
  const n = positions.length / 3
  const index = Uint32Array.from(mesh.index ?? Array.from({ length: n }, (_, i) => i))
  // Count each vertex's neighbors (each edge seen twice, once per triangle, is deduplicated below).
  const lists: number[][] = Array.from({ length: n }, () => [])
  for (let t = 0; t < index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = index[t + k]
      const b = index[t + ((k + 1) % 3)]
      lists[a].push(b)
      lists[b].push(a)
    }
  const adjStart = new Int32Array(n + 1)
  const flat: number[] = []
  for (let v = 0; v < n; v++) {
    adjStart[v] = flat.length
    for (const u of new Set(lists[v])) flat.push(u)
  }
  adjStart[n] = flat.length
  const adjVert = Int32Array.from(flat)
  const adjLen = new Float64Array(flat.length)
  for (let v = 0; v < n; v++)
    for (let i = adjStart[v]; i < adjStart[v + 1]; i++) adjLen[i] = dist(positions, v, adjVert[i])
  return { positions, index, vertexCount: n, adjStart, adjVert, adjLen }
}

function dist(p: Float64Array, a: number, b: number): number {
  return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
}

/**
 * Surface distance from the nearest of `sources` to every vertex.
 *
 * Step 1 walks along triangle edges (Dijkstra's shortest paths). Edge paths
 * zig-zag, so they come out a few percent too long. Step 2 (`exact`, on by
 * default) fixes that by letting the distance cut straight across triangles.
 * Vertices that can't be reached get Infinity. With `allowed`, only those
 * vertices are walked over (much faster when you only care about one part).
 */
export function geodesic(topo: Topology, sources: number[], exact = true, allowed?: Uint8Array): Float64Array {
  const d = new Float64Array(topo.vertexCount).fill(Infinity)
  const heap = new MinHeap()
  for (const s of sources) {
    d[s] = 0
    heap.push(0, s)
  }
  const order: number[] = []
  while (heap.size > 0) {
    const [dv, v] = heap.pop()
    if (dv > d[v]) continue
    order.push(v)
    for (let i = topo.adjStart[v]; i < topo.adjStart[v + 1]; i++) {
      const u = topo.adjVert[i]
      if (allowed && !allowed[u]) continue
      const du = dv + topo.adjLen[i]
      if (du < d[u]) {
        d[u] = du
        heap.push(du, u)
      }
    }
  }
  if (exact) straighten(topo, d, order, new Set(sources))
  return d
}

/**
 * Improve edge-path distances by letting paths cross triangles in a straight
 * line. Triangles are visited from near to far, a few times over, and each
 * corner's distance is recomputed from the other two corners.
 */
function straighten(topo: Topology, d: Float64Array, order: number[], fixed: Set<number>) {
  const { positions: p, index } = topo
  const rank = new Int32Array(topo.vertexCount)
  order.forEach((v, i) => (rank[v] = i))
  const faces: number[] = []
  for (let t = 0; t < index.length / 3; t++)
    if (Number.isFinite(d[index[t * 3]]) && Number.isFinite(d[index[t * 3 + 1]]) && Number.isFinite(d[index[t * 3 + 2]])) faces.push(t)
  const faceRank = (t: number) => Math.min(rank[index[t * 3]], rank[index[t * 3 + 1]], rank[index[t * 3 + 2]])
  faces.sort((a, b) => faceRank(a) - faceRank(b))
  for (let pass = 0; pass < 6; pass++) {
    let changed = 0
    for (const t of faces)
      for (let k = 0; k < 3; k++) {
        const a = index[t * 3 + k]
        const b = index[t * 3 + ((k + 1) % 3)]
        const c = index[t * 3 + ((k + 2) % 3)]
        if (fixed.has(c) || !Number.isFinite(d[a]) || !Number.isFinite(d[b])) continue
        const dc = acrossTriangle(p, a, b, c, d[a], d[b])
        if (dc < d[c] - 1e-12) {
          changed = Math.max(changed, d[c] - dc)
          d[c] = dc
        }
      }
    if (changed < 1e-9) break
  }
}

/**
 * Distance to corner C, given the distances to A and B, assuming the path
 * arrives in a straight line across edge AB (unfold the triangle flat and
 * place a "virtual source" that is dA from A and dB from B).
 */
function acrossTriangle(p: Float64Array, a: number, b: number, c: number, dA: number, dB: number): number {
  const ex = p[b * 3] - p[a * 3], ey = p[b * 3 + 1] - p[a * 3 + 1], ez = p[b * 3 + 2] - p[a * 3 + 2]
  const e = Math.hypot(ex, ey, ez)
  const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]
  const fallback = Math.min(dA + Math.hypot(vx, vy, vz), dB + dist(p, b, c))
  if (e === 0) return fallback
  // C in 2D: x along AB, y away from it.
  const cx = (vx * ex + vy * ey + vz * ez) / e
  const cy = Math.sqrt(Math.max(0, vx * vx + vy * vy + vz * vz - cx * cx))
  // Virtual source on the other side of AB.
  const sx = (dA * dA - dB * dB + e * e) / (2 * e)
  const h2 = dA * dA - sx * sx
  if (h2 < 0 || cy === 0) return fallback
  const sy = -Math.sqrt(h2)
  // The straight line from the source to C must pass through edge AB.
  const x = sx + ((cx - sx) * -sy) / (cy - sy)
  if (x < 0 || x > e) return fallback
  return Math.min(fallback, Math.max(dA, dB, Math.hypot(cx - sx, cy - sy)))
}

/**
 * Total length of the ring(s) where the surface distance equals each level.
 * (Like cutting the model with a plane, except the "cut" is every point at the
 * same walking distance.) `levels` must be ascending.
 */
export function levelLengths(topo: Topology, d: ArrayLike<number>, levels: number[]): number[] {
  const out = levels.map(() => 0)
  const { positions: p, index } = topo
  const pt = [0, 0, 0, 0, 0, 0]
  for (let t = 0; t < index.length; t += 3) {
    const v = [index[t], index[t + 1], index[t + 2]]
    const dv = [d[v[0]], d[v[1]], d[v[2]]]
    if (!dv.every(Number.isFinite)) continue
    const lo = Math.min(...dv)
    const hi = Math.max(...dv)
    for (let i = lowerBound(levels, lo); i < levels.length && levels[i] < hi; i++) {
      const L = levels[i]
      let m = 0
      for (let k = 0; k < 3 && m < 6; k++) {
        const a = k, b = (k + 1) % 3
        if ((dv[a] <= L && dv[b] > L) || (dv[b] <= L && dv[a] > L)) {
          const f = (L - dv[a]) / (dv[b] - dv[a])
          for (let j = 0; j < 3; j++) pt[m + j] = p[v[a] * 3 + j] + f * (p[v[b] * 3 + j] - p[v[a] * 3 + j])
          m += 3
        }
      }
      if (m === 6) out[i] += Math.hypot(pt[0] - pt[3], pt[1] - pt[4], pt[2] - pt[5])
    }
  }
  return out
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

/** A simple priority queue: always hands back the smallest distance first. */
class MinHeap {
  private keys: number[] = []
  private vals: number[] = []
  get size() {
    return this.keys.length
  }
  push(k: number, v: number) {
    const { keys, vals } = this
    let i = keys.length
    keys.push(k)
    vals.push(v)
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (keys[parent] <= k) break
      keys[i] = keys[parent]
      vals[i] = vals[parent]
      i = parent
    }
    keys[i] = k
    vals[i] = v
  }
  pop(): [number, number] {
    const { keys, vals } = this
    const top: [number, number] = [keys[0], vals[0]]
    const k = keys.pop()!
    const v = vals.pop()!
    if (keys.length > 0) {
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        if (l >= keys.length) break
        const c = l + 1 < keys.length && keys[l + 1] < keys[l] ? l + 1 : l
        if (keys[c] >= k) break
        keys[i] = keys[c]
        vals[i] = vals[c]
        i = c
      }
      keys[i] = k
      vals[i] = v
    }
    return top
  }
}
