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

/**
 * Balls joined with a visible crease where they meet, like a stuffed toy
 * sewn from separate pieces (blobMesh's metaballs melt into each other
 * instead). Same coordinates as blobMesh.
 */
export function unionMesh(balls: [number, number, number, number][], resolution = 72): MeshData {
  const mc = new MarchingCubes(resolution, new MeshBasicMaterial(), false, false, 600000)
  const s = mc.size
  // Positive inside: how far inside the nearest ball each grid point is.
  for (let z = 0; z < s; z++)
    for (let y = 0; y < s; y++)
      for (let x = 0; x < s; x++) {
        let v = -Infinity
        for (const [bx, by, bz, r] of balls) v = Math.max(v, r - Math.hypot(x / s - bx, y / s - by, z / s - bz))
        mc.field[x + y * s + z * s * s] = v
      }
  mc.isolation = 0
  mc.update()
  return weld({ positions: mc.positionArray.slice(0, mc.count * 3) })
}

/** A sitting bear made of balls: body, head, ears, legs, and arms reaching out sideways. */
export const BALL_BEAR: [number, number, number, number][] = [
  [0.5, 0.38, 0.5, 0.17], // body
  [0.5, 0.64, 0.5, 0.13], // head
  [0.4, 0.77, 0.5, 0.05], // left ear
  [0.6, 0.77, 0.5, 0.05], // right ear
  [0.42, 0.2, 0.5, 0.07], // left leg
  [0.58, 0.2, 0.5, 0.07], // right leg
  [0.31, 0.45, 0.5, 0.05], [0.25, 0.45, 0.5, 0.045], // left arm
  [0.69, 0.45, 0.5, 0.05], [0.75, 0.45, 0.5, 0.045], // right arm
]
