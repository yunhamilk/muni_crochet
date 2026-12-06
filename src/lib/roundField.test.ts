import { describe, expect, it } from 'vitest'
import { SphereGeometry } from 'three'
import { buildTopology, geodesic, levelLengths, type Topology } from './geodesic'
import { weld } from './meshPrep'
import { roundField } from './roundField'
import { blobMesh } from './testShapes'

/** How many separate loops the points at `level` make. */
function loopsAt(topo: Topology, d: ArrayLike<number>, level: number): number {
  const n = topo.vertexCount
  const idx = topo.index
  const parent = new Map<number, number>()
  const find = (x: number): number => {
    const p = parent.get(x)!
    if (p === x) return x
    const r = find(p)
    parent.set(x, r)
    return r
  }
  for (let t = 0; t < idx.length; t += 3) {
    const keys: number[] = []
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k], b = idx[t + ((k + 1) % 3)]
      if ((d[a] <= level && d[b] > level) || (d[b] <= level && d[a] > level)) keys.push(a < b ? a * n + b : b * n + a)
    }
    if (keys.length !== 2) continue
    for (const k of keys) if (!parent.has(k)) parent.set(k, k)
    parent.set(find(keys[0]), find(keys[1]))
  }
  return new Set([...parent.keys()].map(find)).size
}

/** The lowest point (where a body's magic ring goes) and the point farthest from it. */
function ends(topo: Topology) {
  const p = topo.positions
  let start = 0
  for (let v = 0; v < topo.vertexCount; v++) if (p[v * 3 + 1] < p[start * 3 + 1]) start = v
  const d = geodesic(topo, [start])
  let far = start
  for (let v = 0; v < d.length; v++) if (d[v] > d[far]) far = v
  return { start, far, walk: d }
}

describe('where the rounds go', () => {
  it('on a ball, rounds are the usual circles of latitude', () => {
    const R = 3
    const topo = buildTopology(weld({ positions: Array.from(new SphereGeometry(R, 64, 48).toNonIndexed().attributes.position.array) }))
    const { start, far } = ends(topo)
    const f = roundField(topo, start, [far])
    let max = 0
    for (const x of f) max = Math.max(max, x)
    expect(max).toBeCloseTo(Math.PI * R, 0) // pole to pole along the surface
    // The ring at distance s from the pole is 2πR·sin(s/R) around.
    const levels = [1, 2, 3, 4, 5, 6, 8].map((s) => s * 1.0)
    const lens = levelLengths(topo, f, levels)
    levels.forEach((s, i) => expect(lens[i] / (2 * Math.PI * R * Math.sin(s / R))).toBeCloseTo(1, 1))
  })

  it('on a lumpy body (a hump on the back), every round is one single loop', () => {
    // A body with a head on top and a hump on its back, like the AI's bunnies.
    const mesh = blobMesh([
      [0.5, 0.35, 0.5, 0.2], // body
      [0.5, 0.68, 0.52, 0.14], // head
      [0.5, 0.52, 0.3, 0.09], // hump on the back
    ])
    const topo = buildTopology(mesh)
    const { start, far, walk } = ends(topo)
    let walkMax = 0
    for (const x of walk) walkMax = Math.max(walkMax, x)
    // Plain walking distance splits somewhere (that's the bug this guards against)...
    const steps = Array.from({ length: 60 }, (_, k) => ((k + 0.5) / 60) * walkMax)
    expect(Math.max(...steps.map((L) => loopsAt(topo, walk, L)))).toBeGreaterThan(1)
    // ...but the rounds never do.
    const f = roundField(topo, start, [far], walk)
    let fMax = 0
    for (const x of f) if (Number.isFinite(x)) fMax = Math.max(fMax, x)
    for (let k = 1; k < 60; k++) expect(loopsAt(topo, f, (k / 60) * fMax)).toBe(1)
  })

  it('rounds are spread evenly: as many stitches as the surface needs', () => {
    const mesh = blobMesh([
      [0.5, 0.35, 0.5, 0.2],
      [0.5, 0.68, 0.52, 0.14],
      [0.5, 0.52, 0.3, 0.09],
    ])
    const topo = buildTopology(mesh)
    const { start, far } = ends(topo)
    const f = roundField(topo, start, [far])
    let fMax = 0
    for (const x of f) if (Number.isFinite(x)) fMax = Math.max(fMax, x)
    // Area of the surface ≈ sum of ring length × round height.
    const h = fMax / 200
    const lens = levelLengths(topo, f, Array.from({ length: 200 }, (_, k) => (k + 0.5) * h))
    const fromRings = lens.reduce((a, b) => a + b, 0) * h
    const p = topo.positions, idx = topo.index
    let area = 0
    for (let t = 0; t < idx.length; t += 3) {
      const a = [0, 1, 2].map((j) => p[idx[t + 1] * 3 + j] - p[idx[t] * 3 + j])
      const b = [0, 1, 2].map((j) => p[idx[t + 2] * 3 + j] - p[idx[t] * 3 + j])
      area += 0.5 * Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    }
    expect(fromRings / area).toBeGreaterThan(0.95)
    expect(fromRings / area).toBeLessThan(1.05)
  })

  it('near the magic ring the rounds are true circles, not pushed off-center', () => {
    const mesh = blobMesh([
      [0.5, 0.35, 0.5, 0.2],
      [0.5, 0.68, 0.52, 0.14],
      [0.5, 0.52, 0.3, 0.09],
    ])
    const topo = buildTopology(mesh)
    const { start, far, walk } = ends(topo)
    const f = roundField(topo, start, [far], walk)
    // For the first quarter of the way (well before anything could split), it's plain walking distance.
    let max = 0
    for (const x of walk) max = Math.max(max, x)
    for (let v = 0; v < walk.length; v++) if (walk[v] < 0.25 * max) expect(f[v]).toBeCloseTo(walk[v], 9)
  })

  it('a shape that never splits is walking distance all the way', () => {
    const R = 3
    const topo = buildTopology(weld({ positions: Array.from(new SphereGeometry(R, 48, 32).toNonIndexed().attributes.position.array) }))
    const { start, far, walk } = ends(topo)
    const f = roundField(topo, start, [far], walk)
    for (let v = 0; v < walk.length; v++) expect(f[v]).toBe(walk[v])
  })
})

