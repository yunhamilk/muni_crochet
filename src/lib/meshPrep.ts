// Turn a loaded 3D model (a three.js scene from a .glb file) into one plain
// triangle mesh, then stand it up, center it and size it in centimeters.
// No React here, so all of it can be unit-tested.

import { Matrix4, Mesh, Vector3, type Object3D } from 'three'
import type { MeshData } from './slice'

/**
 * Merge every mesh in a scene into one MeshData, with each mesh's position,
 * rotation and scale in the scene applied (its "world transform").
 * Points that sit in the same place are joined, so the result is one connected
 * surface where the original was (glTF files often split points at seams).
 */
export function meshDataFromObject(root: Object3D): MeshData {
  root.updateMatrixWorld(true)
  const positions: number[] = []
  const index: number[] = []
  const v = new Vector3()
  root.traverse((obj) => {
    if (!(obj instanceof Mesh)) return
    const geo = obj.geometry
    const pos = geo.getAttribute('position')
    if (!pos) return
    const base = positions.length / 3
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld)
      positions.push(v.x, v.y, v.z)
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) index.push(base + geo.index.getX(i))
    else for (let i = 0; i < pos.count; i++) index.push(base + i)
  })
  return weld({ positions, index })
}

/** Join vertices closer than `tolerance` (relative to the model size) into one. */
export function weld(mesh: MeshData, tolerance = 1e-6): MeshData {
  const p = mesh.positions
  const n = p.length / 3
  const [min, max] = bounds(mesh)
  const size = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1
  const q = 1 / (tolerance * size)
  const seen = new Map<string, number>()
  const remap = new Uint32Array(n)
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(p[i * 3] * q)},${Math.round(p[i * 3 + 1] * q)},${Math.round(p[i * 3 + 2] * q)}`
    let j = seen.get(key)
    if (j === undefined) {
      j = out.length / 3
      seen.set(key, j)
      out.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
    }
    remap[i] = j
  }
  const idx = mesh.index ?? Array.from({ length: n }, (_, i) => i)
  const index: number[] = []
  for (let t = 0; t < idx.length; t += 3) {
    const a = remap[idx[t]], b = remap[idx[t + 1]], c = remap[idx[t + 2]]
    if (a !== b && b !== c && a !== c) index.push(a, b, c) // drop collapsed triangles
  }
  return { positions: new Float32Array(out), index: new Uint32Array(index) }
}

/** Smallest and largest x, y, z. */
export function bounds(mesh: MeshData): [number[], number[]] {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const p = mesh.positions
  for (let i = 0; i < p.length; i += 3)
    for (let k = 0; k < 3; k++) {
      if (p[i + k] < min[k]) min[k] = p[i + k]
      if (p[i + k] > max[k]) max[k] = p[i + k]
    }
  return [min, max]
}

/** Which direction of the model should point up. */
export type UpAxis = '+Y' | '-Y' | '+X' | '-X' | '+Z' | '-Z'
export const UP_AXES: UpAxis[] = ['+Y', '-Y', '+X', '-X', '+Z', '-Z']

export interface Placement {
  /** Which of the model's own axes becomes "up". AI models usually come out +Y up. */
  up: UpAxis
  /** Extra small tilts in degrees, for models that come out slightly crooked. */
  tiltX: number
  tiltZ: number
  /** Finished height of the toy in cm. */
  heightCm: number
}

export const DEFAULT_PLACEMENT: Placement = { up: '+Y', tiltX: 0, tiltZ: 0, heightCm: 10 }

/** Rotation that turns the chosen axis into +Y, followed by the tilts. */
export function placementRotation(up: UpAxis, tiltX = 0, tiltZ = 0): Matrix4 {
  const r = new Matrix4()
  const h = Math.PI / 2
  switch (up) {
    case '+Y': break
    case '-Y': r.makeRotationX(Math.PI); break
    case '+X': r.makeRotationZ(h); break // +X → +Y
    case '-X': r.makeRotationZ(-h); break
    case '+Z': r.makeRotationX(-h); break // +Z → +Y
    case '-Z': r.makeRotationX(h); break
  }
  const deg = Math.PI / 180
  return new Matrix4().makeRotationZ(tiltZ * deg).multiply(new Matrix4().makeRotationX(tiltX * deg)).multiply(r)
}

/**
 * Stand the model up, then scale it so it is `heightCm` tall, with its base at
 * y = 0 and centered over the origin. Units of the result are centimeters.
 */
export function placeMesh(mesh: MeshData, placement: Placement): MeshData {
  const m = placementRotation(placement.up, placement.tiltX, placement.tiltZ)
  const p = mesh.positions
  const out = new Float32Array(p.length)
  const v = new Vector3()
  for (let i = 0; i < p.length; i += 3) {
    v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m)
    out[i] = v.x
    out[i + 1] = v.y
    out[i + 2] = v.z
  }
  const rotated: MeshData = { positions: out, index: mesh.index }
  const [min, max] = bounds(rotated)
  const height = max[1] - min[1]
  const s = height > 0 ? placement.heightCm / height : 1
  const cx = (min[0] + max[0]) / 2
  const cz = (min[2] + max[2]) / 2
  for (let i = 0; i < out.length; i += 3) {
    out[i] = (out[i] - cx) * s
    out[i + 1] = (out[i + 1] - min[1]) * s
    out[i + 2] = (out[i + 2] - cz) * s
  }
  return rotated
}

/**
 * Which connected group each triangle is in, numbered from 0 in the order
 * they're first met. Triangles that share a corner are connected. With
 * `triangles`, only those are looked at, and the answer is in their order.
 */
export function triangleGroups(index: ArrayLike<number>, triangles?: number[]): Int32Array {
  const list = triangles ?? Array.from({ length: index.length / 3 }, (_, t) => t)
  let points = 0
  for (let i = 0; i < index.length; i++) points = Math.max(points, index[i] + 1)
  const parent = Int32Array.from({ length: points }, (_, i) => i)
  const find = (x: number) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]]
      x = parent[x]
    }
    return x
  }
  for (const t of list) {
    parent[find(index[t * 3])] = find(index[t * 3 + 1])
    parent[find(index[t * 3 + 1])] = find(index[t * 3 + 2])
  }
  const number = new Map<number, number>()
  return Int32Array.from(list, (t) => {
    const root = find(index[t * 3])
    if (!number.has(root)) number.set(root, number.size)
    return number.get(root)!
  })
}

/**
 * Split a mesh into its separate, unconnected parts (e.g. a hat that isn't
 * attached to a head), biggest first.
 */
export function splitComponents(mesh: MeshData): MeshData[] {
  const idx = mesh.index ?? Array.from({ length: mesh.positions.length / 3 }, (_, i) => i)
  const group = triangleGroups(idx)
  const groups: number[][] = []
  group.forEach((g, t) => (groups[g] ??= []).push(idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]))
  return groups
    .sort((a, b) => b.length - a.length)
    .map((tris) => {
      const remap = new Map<number, number>()
      const positions: number[] = []
      const index = tris.map((i) => {
        let j = remap.get(i)
        if (j === undefined) {
          j = positions.length / 3
          remap.set(i, j)
          positions.push(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2])
        }
        return j
      })
      return { positions, index }
    })
}

/**
 * Quick quality check: an edge used by exactly two triangles is "closed".
 * Returns how many edges are open (holes) or shared by more than two triangles.
 */
export function meshQuality(mesh: MeshData) {
  const idx = mesh.index ?? Array.from({ length: mesh.positions.length / 3 }, (_, i) => i)
  const uses = new Map<number, number>()
  const n = mesh.positions.length / 3
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)]
      const key = a < b ? a * n + b : b * n + a
      uses.set(key, (uses.get(key) ?? 0) + 1)
    }
  let open = 0
  let overused = 0
  for (const u of uses.values()) {
    if (u === 1) open++
    else if (u > 2) overused++
  }
  return { triangles: idx.length / 3, vertices: n, openEdges: open, nonManifoldEdges: overused, watertight: open === 0 }
}

/**
 * Remove small floating bits: separate pieces of the mesh that aren't
 * connected to the main shape. AI models often leave these "sprinkles" where
 * the drawing had thin or pixelly lines (whiskers, hair, shading).
 *
 * A piece is kept if it has at least `minFraction` of the biggest piece's
 * triangles (default 2%), so real detached parts like a separate ear survive.
 * Returns the cleaned mesh and how many pieces were removed.
 */
export function removeFloaters(mesh: MeshData, minFraction = 0.02): { mesh: MeshData; removed: number } {
  const idx = mesh.index ?? Array.from({ length: mesh.positions.length / 3 }, (_, i) => i)
  const n = mesh.positions.length / 3
  const group = triangleGroups(idx)
  const triCount: number[] = []
  for (const g of group) triCount[g] = (triCount[g] ?? 0) + 1
  const biggest = Math.max(0, ...triCount)
  const keep = triCount.map((c) => c >= biggest * minFraction)
  const removed = keep.filter((k) => !k).length
  if (removed === 0) return { mesh, removed }

  // Copy over only the kept triangles, and only the points they use, so the
  // floaters can't affect the model's height or centering later.
  const remap = new Int32Array(n).fill(-1)
  const positions: number[] = []
  const index: number[] = []
  for (let t = 0; t < idx.length; t += 3) {
    if (!keep[group[t / 3]]) continue
    for (let k = 0; k < 3; k++) {
      const i = idx[t + k]
      if (remap[i] < 0) {
        remap[i] = positions.length / 3
        positions.push(mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2])
      }
      index.push(remap[i])
    }
  }
  return { mesh: { positions: new Float32Array(positions), index: new Uint32Array(index) }, removed }
}
