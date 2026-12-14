// The real pipeline, the same steps the studio takes: an AI model (.glb) is
// split into crochet pieces, then sliced into rounds at a chosen size.
// Plain functions, so the website runs them in a worker and the script that
// makes the examples runs them in Node.

import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { meshDataFromObject, placeMesh, removeFloaters } from '../../src/lib/meshPrep'
import { classicPattern } from '../../src/lib/classic'
import { partsFromCuts, preparePartModel, suggestCuts, type Part } from '../../src/lib/parts'
import type { Gauge, PatternPiece } from '../../src/lib/pieces'
import { simplifyMesh } from '../../src/lib/simplify'

/** A model with its pieces found: everything needed to write the pattern at any size. */
export interface Shape {
  positions: Float32Array
  index: Uint32Array
  /** Which piece each triangle belongs to. */
  faceParts: Int32Array
  parts: Part[]
}

export interface Measured {
  pieces: PatternPiece[]
  warnings: string[]
  /** The model stood up at its finished size, in cm. */
  positions: Float32Array
}

export async function analyse(glb: ArrayBuffer): Promise<Shape> {
  const gltf = await new GLTFLoader().parseAsync(glb, '')
  const { mesh } = removeFloaters(meshDataFromObject(gltf.scene))
  if (mesh.positions.length === 0) throw new Error('The AI sent back an empty model.')
  const model = preparePartModel(await simplifyMesh(mesh))
  const grouping = partsFromCuts(model, suggestCuts(model))
  return {
    positions: Float32Array.from(model.mesh.positions),
    index: Uint32Array.from(model.mesh.index!),
    faceParts: grouping.faceParts,
    parts: grouping.parts,
  }
}

export function measure(shape: Shape, heightCm: number, gauge: Gauge): Measured {
  const placed = placeMesh(shape, { up: '+Y', tiltX: 0, tiltZ: 0, heightCm })
  const grouping = { parts: shape.parts, faceParts: shape.faceParts }
  const { pieces, warnings } = classicPattern(placed, grouping, gauge)
  return { pieces, warnings, positions: Float32Array.from(placed.positions) }
}

// --- Example files: a Shape packed small ---

export function pack(s: Shape): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify({ v: s.positions.length, t: s.index.length, parts: s.parts }))
  const pad = (4 - (head.length % 4)) % 4
  const out = new Uint8Array(8 + head.length + pad + s.positions.length * 4 + s.index.length * 2 + s.faceParts.length)
  new Uint32Array(out.buffer, 0, 2).set([head.length, pad])
  out.set(head, 8)
  let at = 8 + head.length + pad
  new Float32Array(out.buffer, at, s.positions.length).set(s.positions)
  at += s.positions.length * 4
  new Uint16Array(out.buffer, at, s.index.length).set(s.index)
  out.set(s.faceParts, at + s.index.length * 2)
  return out
}

export function unpack(buffer: ArrayBuffer): Shape {
  const [len, pad] = new Uint32Array(buffer, 0, 2)
  const { v, t, parts } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, len))) as { v: number; t: number; parts: Part[] }
  let at = 8 + len + pad
  const positions = new Float32Array(buffer.slice(at, at + v * 4))
  at += v * 4
  return {
    positions,
    index: Uint32Array.from(new Uint16Array(buffer, at, t)),
    faceParts: Int32Array.from(new Uint8Array(buffer, at + t * 2, t / 3)),
    parts,
  }
}
