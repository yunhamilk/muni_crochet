import { describe, expect, it } from 'vitest'
import { SphereGeometry } from 'three'
import { weld } from './meshPrep'
import { buildTopology, geodesic, levelLengths } from './geodesic'

function sphere(r: number, w = 64, h = 32) {
  const g = new SphereGeometry(r, w, h)
  return weld({ positions: Array.from(g.attributes.position.array), index: Array.from(g.index!.array) })
}

describe('geodesic distance on a ball', () => {
  const r = 2
  const mesh = sphere(r)
  const topo = buildTopology(mesh)
  // Three.js spheres have their north pole at the top (largest y).
  let top = 0
  for (let v = 0; v < topo.vertexCount; v++) if (topo.positions[v * 3 + 1] > topo.positions[top * 3 + 1]) top = v
  const d = geodesic(topo, [top])

  it('pole to south pole is half way round (π r)', () => {
    expect(Math.max(...d)).toBeCloseTo(Math.PI * r, 1)
  })

  it('pole to equator is a quarter of the way round (π r / 2), to within 1%', () => {
    for (let v = 0; v < topo.vertexCount; v++) {
      if (Math.abs(topo.positions[v * 3 + 1]) > 1e-6) continue
      expect(Math.abs(d[v] - (Math.PI * r) / 2) / ((Math.PI * r) / 2)).toBeLessThan(0.01)
    }
  })

  it('rings of equal distance have the right length (2π r sin(s / r))', () => {
    const levels = [0.5, 1, Math.PI * r / 2, 4]
    const got = levelLengths(topo, d, levels)
    levels.forEach((s, i) => {
      const want = 2 * Math.PI * r * Math.sin(s / r)
      expect(Math.abs(got[i] - want) / want).toBeLessThan(0.02)
    })
  })
})

describe('geodesic distance on a flat sheet', () => {
  // A 20 x 20 grid of squares, each split into two triangles. Walking along
  // edges only, the far corner is 40 away; the true straight line is 20√2 ≈ 28.3.
  const N = 20
  const positions: number[] = []
  const index: number[] = []
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) positions.push(i, 0, j)
  const id = (i: number, j: number) => j * (N + 1) + i
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) index.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1))
  const topo = buildTopology({ positions, index })

  it('cuts straight across triangles instead of zig-zagging along edges', () => {
    // Aim at a point whose straight line doesn't follow any edge.
    const d = geodesic(topo, [id(0, 0)])
    const rough = geodesic(topo, [id(0, 0)], false)
    const far = id(N, 5) // straight line: √(20² + 5²) ≈ 20.6; along edges ≈ 22.1
    expect(d[far]).toBeCloseTo(Math.hypot(N, 5), 1)
    expect(rough[far]).toBeGreaterThan(d[far] + 0.5)
  })
})
