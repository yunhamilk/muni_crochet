import { describe, expect, it } from 'vitest'
import { BoxGeometry, Group, Mesh, SphereGeometry } from 'three'
import { bounds, meshDataFromObject, meshQuality, placeMesh, removeFloaters, splitComponents, weld } from './meshPrep'
import { blobMesh, BEAR_BALLS } from './testShapes'

describe('meshDataFromObject', () => {
  it('merges every mesh with its position, rotation and scale applied', () => {
    const root = new Group()
    const a = new Mesh(new BoxGeometry(1, 1, 1))
    a.position.set(5, 0, 0)
    const child = new Group()
    child.scale.set(2, 2, 2)
    child.position.set(0, 10, 0)
    const b = new Mesh(new BoxGeometry(1, 1, 1)) // inside a scaled, moved group
    child.add(b)
    root.add(a, child)

    const m = meshDataFromObject(root)
    const [min, max] = bounds(m)
    expect(min).toEqual([-1, -0.5, -1])
    expect(max).toEqual([5.5, 11, 1])
    expect(m.index!.length / 3).toBe(24) // 12 triangles per box
    expect(splitComponents(m)).toHaveLength(2)
  })
})

describe('weld', () => {
  it('closes the seams of a sphere so it is watertight', () => {
    const g = new SphereGeometry(1, 16, 8).toNonIndexed() // every triangle separate
    const before = meshQuality({ positions: g.attributes.position.array })
    expect(before.watertight).toBe(false)
    const after = meshQuality(weld({ positions: g.attributes.position.array }))
    expect(after.watertight).toBe(true)
    expect(after.nonManifoldEdges).toBe(0)
  })
})

describe('placeMesh', () => {
  const tallAlongX = meshDataFromObject(new Mesh(new BoxGeometry(4, 1, 2)))

  it('stands the model up on the chosen axis and sizes it in cm', () => {
    const m = placeMesh(tallAlongX, { up: '+X', tiltX: 0, tiltZ: 0, heightCm: 12 })
    const [min, max] = bounds(m)
    expect(min[1]).toBeCloseTo(0) // base sits on the floor
    expect(max[1]).toBeCloseTo(12) // 4 units tall → 12 cm
    expect(max[0] - min[0]).toBeCloseTo(3) // the 1-unit side, scaled by 3
    expect(min[0] + max[0]).toBeCloseTo(0) // centered
    expect(min[2] + max[2]).toBeCloseTo(0)
  })

  it('can flip a model that came out upside down', () => {
    // a cone-ish blob: big ball at the bottom, small one on top
    const snowman = blobMesh([[0.5, 0.35, 0.5, 0.2], [0.5, 0.65, 0.5, 0.1]], 32)
    const upright = placeMesh(snowman, { up: '+Y', tiltX: 0, tiltZ: 0, heightCm: 10 })
    const flipped = placeMesh(snowman, { up: '-Y', tiltX: 0, tiltZ: 0, heightCm: 10 })
    const lowWidth = (m: typeof upright) => {
      const p = m.positions
      let w = 0
      for (let i = 0; i < p.length; i += 3) if (p[i + 1] < 3) w = Math.max(w, Math.abs(p[i]))
      return w
    }
    expect(lowWidth(upright)).toBeGreaterThan(lowWidth(flipped))
  })
})

describe('the test bear', () => {
  it('is one closed surface, like the AI meshes', () => {
    const q = meshQuality(blobMesh(BEAR_BALLS))
    expect(q.watertight).toBe(true)
    expect(splitComponents(blobMesh(BEAR_BALLS))).toHaveLength(1)
  })
})

describe('removeFloaters', () => {
  // A big ball (the toy) with lots of tiny balls floating near it, like the
  // "sprinkles" an AI model leaves where a drawing had pixelly whiskers.
  function withSprinkles(sprinkles: number, sprinkleSize = 0.03, sprinkleDetail = 4) {
    const g = new Group()
    g.add(new Mesh(new SphereGeometry(1, 64, 32)))
    for (let i = 0; i < sprinkles; i++) {
      const s = new Mesh(new SphereGeometry(sprinkleSize, sprinkleDetail, sprinkleDetail))
      s.position.set(Math.cos(i) * 1.3, 0.1 * i, 1.5)
      g.add(s)
    }
    return meshDataFromObject(g)
  }

  it('removes small floating bits and keeps the main shape', () => {
    const { mesh, removed } = removeFloaters(withSprinkles(20))
    expect(removed).toBe(20)
    expect(splitComponents(mesh)).toHaveLength(1)
    // The floaters no longer stretch the model's size.
    const [min, max] = bounds(mesh)
    expect(max[2]).toBeCloseTo(1, 1)
    expect(min[1]).toBeCloseTo(-1, 1)
  })

  it('keeps big separate parts, like a detached ear', () => {
    const g = new Group()
    g.add(new Mesh(new SphereGeometry(1, 64, 32)))
    const ear = new Mesh(new SphereGeometry(0.4, 32, 16))
    ear.position.set(0, 1.6, 0)
    g.add(ear)
    const { removed, mesh } = removeFloaters(meshDataFromObject(g))
    expect(removed).toBe(0)
    expect(splitComponents(mesh)).toHaveLength(2)
  })

  it('leaves a clean model untouched', () => {
    const m = withSprinkles(0)
    const r = removeFloaters(m)
    expect(r.removed).toBe(0)
    expect(r.mesh).toBe(m)
  })
})
