import { describe, expect, it } from 'vitest'
import { SphereGeometry, TorusGeometry } from 'three'
import { crossSectionLoops, crossSections, loopInside } from './crossSection'
import { weld } from './meshPrep'
import type { MeshData } from './slice'

/** three.js geometry → welded MeshData, optionally shifted along x. */
function toMesh(g: SphereGeometry | TorusGeometry, dx = 0): MeshData {
  const p = Array.from(g.attributes.position.array)
  for (let i = 0; i < p.length; i += 3) p[i] += dx
  return weld({ positions: p, index: g.index ? Array.from(g.index.array) : null })
}

function join(a: MeshData, b: MeshData): MeshData {
  const off = a.positions.length / 3
  return {
    positions: [...Array.from(a.positions), ...Array.from(b.positions)],
    index: [...Array.from(a.index!), ...Array.from(b.index!).map((i) => i + off)],
  }
}

describe('crossSectionLoops', () => {
  it('finds one loop around a sphere, the right length', () => {
    const loops = crossSectionLoops(toMesh(new SphereGeometry(2, 96, 48)), 0.01)
    expect(loops).toHaveLength(1)
    expect(loops[0].length).toBeCloseTo(2 * Math.PI * 2, 1)
    expect(loops[0].cx).toBeCloseTo(0, 2)
  })

  it('tells two side-by-side parts apart, with their positions', () => {
    const two = join(toMesh(new SphereGeometry(1, 32, 16), -3), toMesh(new SphereGeometry(0.5, 32, 16), 3))
    const loops = crossSectionLoops(two, 0.01)
    expect(loops).toHaveLength(2)
    // biggest first
    expect(loops[0].cx).toBeCloseTo(-3, 1)
    expect(loops[1].cx).toBeCloseTo(3, 1)
    expect(loops[0].length).toBeGreaterThan(loops[1].length)
  })

  it('spots a hole: a ring lying flat cuts into an outer and an inner loop', () => {
    const torus = new TorusGeometry(3, 1, 24, 64).rotateX(Math.PI / 2)
    const [outer, inner] = crossSectionLoops(toMesh(torus), 0.01)
    expect(outer.length).toBeCloseTo(2 * Math.PI * 4, 0)
    expect(inner.length).toBeCloseTo(2 * Math.PI * 2, 0)
    expect(loopInside(inner, outer)).toBe(true)
    expect(loopInside(outer, inner)).toBe(false)
  })

  it('gives the same answer for many heights at once', () => {
    const m = toMesh(new SphereGeometry(2, 48, 24))
    const ys = [-1.5, -0.3, 0.2, 1.9]
    const all = crossSections(m, ys)
    ys.forEach((y, i) => expect(all[i]).toEqual(crossSectionLoops(m, y)))
  })

  it('returns nothing above the model', () => {
    expect(crossSectionLoops(toMesh(new SphereGeometry(1, 16, 8)), 5)).toEqual([])
  })
})
