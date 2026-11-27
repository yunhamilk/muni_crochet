// Slice a triangle mesh into horizontal rounds and measure each round's
// circumference. Works on plain arrays so it doesn't depend on three.js.
//
// The idea: cut the mesh with a flat plane at height y. Every triangle that
// crosses the plane leaves a short line segment; together those segments trace
// the outline of the cross-section. Adding up their lengths gives the
// circumference at that height.

export interface MeshData {
  /** x,y,z for each vertex, flattened: [x0, y0, z0, x1, y1, z1, ...] */
  positions: ArrayLike<number>
  /** Three vertex indices per triangle. If omitted, every 3 vertices form a triangle. */
  index?: ArrayLike<number> | null
}

export interface Slice {
  /** Height of the cutting plane. */
  y: number
  /** Total outline length at this height (sum over all loops). */
  circumference: number
  /** How many separate outlines this height cuts through (2 = e.g. two legs). */
  loops: number
}

export function meshHeightRange(mesh: MeshData): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 1; i < mesh.positions.length; i += 3) {
    const y = mesh.positions[i]
    if (y < lo) lo = y
    if (y > hi) hi = y
  }
  return [lo, hi]
}

type P = [number, number] // (x, z) point on the cutting plane

/** Cross-section at one height. */
export function sliceAt(mesh: MeshData, y: number): Slice {
  const pos = mesh.positions
  const triCount = mesh.index ? mesh.index.length / 3 : pos.length / 9
  const vi = (t: number, k: number) => (mesh.index ? mesh.index[t * 3 + k] : t * 3 + k)

  const segments: [P, P][] = []
  for (let t = 0; t < triCount; t++) {
    const pts: P[] = []
    for (let k = 0; k < 3; k++) {
      const a = vi(t, k)
      const b = vi(t, (k + 1) % 3)
      const ya = pos[a * 3 + 1]
      const yb = pos[b * 3 + 1]
      // Does edge a→b cross the plane? (half-open test so shared vertices count once)
      if ((ya <= y && yb > y) || (yb <= y && ya > y)) {
        const f = (y - ya) / (yb - ya)
        pts.push([
          pos[a * 3] + f * (pos[b * 3] - pos[a * 3]),
          pos[a * 3 + 2] + f * (pos[b * 3 + 2] - pos[a * 3 + 2]),
        ])
      }
    }
    if (pts.length === 2) segments.push([pts[0], pts[1]])
  }

  let circumference = 0
  for (const [p, q] of segments) circumference += Math.hypot(p[0] - q[0], p[1] - q[1])
  return { y, circumference, loops: countLoops(segments) }
}

/** Group segments that share endpoints into connected loops. */
function countLoops(segments: [P, P][]): number {
  if (segments.length === 0) return 0
  const key = (p: P) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`
  const parent = new Map<string, string>()
  const find = (k: string): string => {
    let r = k
    while (parent.get(r) !== r) r = parent.get(r)!
    parent.set(k, r)
    return r
  }
  for (const [p, q] of segments) {
    const a = key(p)
    const b = key(q)
    if (!parent.has(a)) parent.set(a, a)
    if (!parent.has(b)) parent.set(b, b)
    parent.set(find(a), find(b))
  }
  const roots = new Set<string>()
  for (const k of parent.keys()) roots.add(find(k))
  return roots.size
}

/**
 * Cut the mesh into rounds `rowHeight` apart, bottom to top.
 * Each slice is taken through the middle of its round.
 */
export function sliceIntoRounds(mesh: MeshData, rowHeight: number): Slice[] {
  const [lo, hi] = meshHeightRange(mesh)
  const n = Math.max(1, Math.round((hi - lo) / rowHeight))
  const h = (hi - lo) / n
  const out: Slice[] = []
  for (let i = 0; i < n; i++) out.push(sliceAt(mesh, lo + h * (i + 0.5)))
  return out
}
