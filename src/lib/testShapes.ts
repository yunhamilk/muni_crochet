// Test-only helpers: build blobby single-surface toys (like the AI's output)
// from "metaballs", using three.js's marching cubes.

import { MeshBasicMaterial } from 'three'
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js'
import { weld } from './meshPrep'
import type { MeshData } from './slice'

const K = 4 // field falloff; balls blend where their reach (1.4 x radius) overlaps

/** Balls as [x, y, z, radius] in 0..1 space; result is in -1..1 space, Y up. */
export function blobMesh(balls: [number, number, number, number][], resolution = 64): MeshData {
  const mc = new MarchingCubes(resolution, new MeshBasicMaterial(), false, false, 400000)
  mc.isolation = K
  mc.reset()
  // A lone ball's surface sits where strength / d² - K = K, i.e. d = radius.
  for (const [x, y, z, r] of balls) mc.addBall(x, y, z, 2 * K * r * r, K)
  mc.update()
  return weld({ positions: mc.positionArray.slice(0, mc.count * 3) })
}

/** A standing bear: body, head, two legs at the bottom, two ears on top. */
export const BEAR_BALLS: [number, number, number, number][] = [
  [0.5, 0.4, 0.5, 0.19], // body
  [0.5, 0.66, 0.5, 0.15], // head
  [0.41, 0.17, 0.5, 0.08], // left leg
  [0.59, 0.17, 0.5, 0.08], // right leg
  [0.38, 0.82, 0.5, 0.055], // left ear
  [0.62, 0.82, 0.5, 0.055], // right ear
]
