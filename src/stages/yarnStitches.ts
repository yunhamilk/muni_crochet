// What one crochet stitch looks like, as tubes of yarn, for the Follow Along
// 3D view. Each shape is drawn in the stitch's own frame:
//   x: along the round (1 = one stitch wide, the stitch spans -0.5..0.5)
//   y: up the fabric (1 = one sc row; the top of every stitch is at +0.5)
//   z: out of the fabric (in stitch widths)
// The view stretches x and y to each stitch's real width and row height.
//
// From the outside, crochet in the round is rows of little "V"s: each stitch
// is two legs that start in the top of the stitch below and fan out to its
// own top loops, which lie along the top edge like a braid. Taller stitches
// have longer legs, with the yarn-over wrapped round them: straight across
// for hdc, slanted for dc. A chain is just its loop.

import { BufferGeometry, CanvasTexture, CatmullRomCurve3, RepeatWrapping, SRGBColorSpace, TubeGeometry, Vector3, type Texture } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type StitchShape = 'sc' | 'hdc' | 'dc' | 'ch'
export const STITCH_SHAPES: StitchShape[] = ['sc', 'hdc', 'dc', 'ch']

/** Yarn thickness (radius), in stitch widths. */
const YARN = 0.2
/** How far along the yarn one twist of its plies takes, in stitch widths. */
const TWIST = 0.4

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)

/** Height of the top loop in the shape (where the stitch's own place on its round is). */
export const TOP_Y = 0.4
/** Where the legs end, below the top loop (in the shape's units): in the top loop of the stitch below. */
const legEnd = (h: number) => TOP_Y - (h - 0.05)
/**
 * From the top loop down to where the legs end, per stitch: the view
 * stretches this to reach the stitch below.
 */
export const STITCH_HEIGHT: Record<StitchShape, number> = { sc: 0.95, hdc: 1.45, dc: 1.95, ch: 1 }

/** Draw with far fewer triangles (for whole toys, thousands of stitches at once). Set only while building. */
let light = false

/** One piece of yarn through the points (a loop if `closed`), its texture running along it. */
function yarn(points: Vector3[], closed = false, r = YARN): BufferGeometry {
  const curve = new CatmullRomCurve3(points, closed, 'catmullrom', 0.5)
  const g = light ? new TubeGeometry(curve, closed ? 9 : 5, r, 5, closed) : new TubeGeometry(curve, closed ? 28 : 14, r, 7, closed)
  // Stretch the texture's length coordinate so the plies twist at the same rate on every piece.
  const uv = g.attributes.uv
  const len = curve.getLength() / TWIST
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len)
  return g
}

/** A loop lying flat in the top of the stitch (along the round, front to back). */
function topLoop(y: number, half: number, depth: number): Vector3[] {
  const pts: Vector3[] = []
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    // A slight tilt, front lower than back, as the loops lie on the edge.
    pts.push(v(half * Math.cos(a), y + 0.04 * Math.sin(a), depth * Math.sin(a)))
  }
  return pts
}

/** A loop wrapped round the legs at height y (the yarn-over), slanted by `slant` across the stitch. */
function wrap(y: number, slant: number): Vector3[] {
  const pts: Vector3[] = []
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2
    const x = 0.3 * Math.cos(a)
    pts.push(v(x, y + slant * Math.cos(a), 0.08 + 0.24 * Math.sin(a)))
  }
  return pts
}

/** The two legs of a stitch `h` rows tall, from the stitch below up to the top loops. */
function legs(h: number): BufferGeometry[] {
  const bottom = legEnd(h)
  return [-1, 1].map((side) => {
    const pts = [
      v(0.02 * side, bottom, 0.02),
      v(0.12 * side, bottom + (h - 0.05) * 0.4, 0.2),
      v(0.26 * side, 0.5 - 0.3, 0.17),
      v(0.3 * side, 0.42, 0.02),
    ]
    return yarn(pts)
  })
}

function build(shape: StitchShape): BufferGeometry {
  const loop = yarn(topLoop(TOP_Y, 0.42, 0.2), true)
  if (shape === 'ch') return yarn(topLoop(0.1, 0.48, 0.16), true)
  if (shape === 'sc') return mergeGeometries([...legs(1), loop])!
  if (shape === 'hdc') return mergeGeometries([...legs(1.5), loop, yarn(wrap(-0.4, 0), true, YARN * 0.9)])!
  return mergeGeometries([...legs(2), loop, yarn(wrap(-0.55, 0.16), true, YARN * 0.9)])!
}

const shapes = new Map<string, BufferGeometry>()
/** The yarn shape for one kind of stitch (made once). `low` = a lighter version for whole toys. */
export function stitchGeometry(shape: StitchShape, low = false): BufferGeometry {
  const key = low ? `${shape} low` : shape
  let g = shapes.get(key)
  if (!g) {
    light = low
    shapes.set(key, (g = build(shape)))
    light = false
  }
  return g
}

let plies: Texture | null = null
/**
 * The twist of the yarn: light and dark bands spiralling round it, one per
 * ply. Grey, so the stitch's own color shows through (and as a bump map,
 * so the plies catch the light).
 */
export function plyTexture(): Texture {
  if (plies) return plies
  const n = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(n, n)
  const PLIES = 3
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      // x: along the yarn, y: round it. Bands where x + PLIES·y is constant spiral round.
      const t = (x / n + (PLIES * y) / n) % 1
      const groove = Math.pow(Math.abs(Math.cos(Math.PI * t)), 6) // dark, narrow, between plies
      const fuzz = 0.04 * Math.sin(x * 12.9898 + y * 78.233) // a little fibre noise
      const c = Math.round(255 * Math.min(1, 1 - 0.28 * groove + fuzz))
      const i = (y * n + x) * 4
      img.data[i] = img.data[i + 1] = img.data[i + 2] = c
      img.data[i + 3] = 255
    }
  ctx.putImageData(img, 0, 0)
  plies = new CanvasTexture(canvas)
  plies.wrapS = plies.wrapT = RepeatWrapping
  plies.colorSpace = SRGBColorSpace
  return plies
}
