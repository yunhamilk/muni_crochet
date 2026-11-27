import { describe, expect, it } from 'vitest'
import { SphereGeometry } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { sliceAt, sliceIntoRounds, type MeshData } from './slice'
import { stitchCountsFromCircumferences } from './stitches'

function toMesh(g: SphereGeometry, dx = 0): MeshData {
  const m = mergeVertices(g.deleteAttribute('normal').deleteAttribute('uv'))
  const p = Array.from(m.attributes.position.array)
  for (let i = 0; i < p.length; i += 3) p[i] += dx
  return { positions: p, index: m.index ? Array.from(m.index.array) : null }
}

describe('slicing a sphere', () => {
  const r = 36 / (2 * Math.PI) // a sphere whose equator is 36 stitches of width 1
  const sphere = toMesh(new SphereGeometry(r, 128, 64))

  it('measures the equator', () => {
    const s = sliceAt(sphere, 0.01)
    expect(s.circumference).toBeCloseTo(2 * Math.PI * r, 0)
    expect(s.loops).toBe(1)
  })

  it('gives a sphere-shaped stitch count curve', () => {
    const counts = stitchCountsFromCircumferences(sliceIntoRounds(sphere, 1).map((s) => s.circumference), 1)
    expect(counts[0]).toBe(6)
    expect(Math.max(...counts)).toBeGreaterThanOrEqual(35)
    expect(Math.max(...counts)).toBeLessThanOrEqual(36)
    // grows, then shrinks
    const peak = counts.indexOf(Math.max(...counts))
    for (let i = 1; i <= peak; i++) expect(counts[i]).toBeGreaterThanOrEqual(counts[i - 1])
    for (let i = peak + 1; i < counts.length; i++) expect(counts[i]).toBeLessThanOrEqual(counts[i - 1])
  })

  it('counts separate pieces at the same height', () => {
    const a = toMesh(new SphereGeometry(1, 32, 16), -3)
    const b = toMesh(new SphereGeometry(1, 32, 16), 3)
    const offset = a.positions.length / 3
    const both: MeshData = {
      positions: [...Array.from(a.positions), ...Array.from(b.positions)],
      index: [...Array.from(a.index!), ...Array.from(b.index!).map((i) => i + offset)],
    }
    expect(sliceAt(both, 0.01).loops).toBe(2)
  })
})
