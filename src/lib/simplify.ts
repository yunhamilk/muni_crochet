// AI models have 250k+ triangles, far more detail than crochet can show. Finding
// parts and rounds is much faster on a lighter copy with ~30k triangles, and the
// shape barely changes (well under 1% of the model's size).

import { MeshoptSimplifier } from 'meshoptimizer'
import type { MeshData } from './slice'

export async function simplifyMesh(mesh: MeshData, maxTriangles = 30000): Promise<MeshData> {
  const n = mesh.positions.length / 3
  const index = Uint32Array.from(mesh.index ?? Array.from({ length: n }, (_, i) => i))
  if (index.length / 3 <= maxTriangles) return mesh
  await MeshoptSimplifier.ready
  // 'Regularize' keeps triangles evenly sized, which makes surface distances more accurate.
  const [out] = MeshoptSimplifier.simplify(index, Float32Array.from(mesh.positions), 3, maxTriangles * 3, 0.01, ['Regularize'])
  // Keep only the points the remaining triangles use.
  const remap = new Int32Array(n).fill(-1)
  const positions: number[] = []
  const newIndex = new Uint32Array(out.length)
  out.forEach((v, i) => {
    if (remap[v] < 0) {
      remap[v] = positions.length / 3
      positions.push(mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2])
    }
    newIndex[i] = remap[v]
  })
  return { positions: new Float32Array(positions), index: newIndex }
}
