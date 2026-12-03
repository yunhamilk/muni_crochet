// Change one crochet piece at a time: make it bigger or smaller, longer or
// shorter, fatter or thinner, turn it, or move it.
//
// Every piece has a PIVOT and an AXIS:
// - the pivot is the middle of where it's sewn on (for the body: its middle),
// - the axis points from the pivot out to the tip (for the body: straight up).
// "Longer" stretches the piece along its axis (more rounds), "fatter" stretches
// it across (more stitches per round). Turning happens around the pivot, so an
// ear swivels around where it's sewn on.
//
// Pieces sewn onto a piece go along with it: turn the head and the ears turn
// with it; make the head bigger and the ears move out with its surface (but
// stay the same size: change them separately if you want).

import type { MeshData } from './slice'

export interface PieceEdit {
  /** Overall size (1 = as found). */
  size: number
  /** Stretch along the piece's axis (1 = as found). More rounds. */
  length: number
  /** Stretch across the piece's axis (1 = as found). More stitches per round. */
  width: number
  /** Turn, in degrees, around the left-right (x), up-down (y) and front-back (z) directions. */
  turn: [number, number, number]
  /** Move, in cm (x = right, y = up, z = toward the front). */
  move: [number, number, number]
}

export const NO_EDIT: PieceEdit = { size: 1, length: 1, width: 1, turn: [0, 0, 0], move: [0, 0, 0] }

export const isNoEdit = (e: PieceEdit) =>
  e.size === 1 && e.length === 1 && e.width === 1 && e.turn.every((x) => x === 0) && e.move.every((x) => x === 0)

/** Where a piece turns around and which way it points. */
export interface Frame {
  pivot: [number, number, number]
  /** Unit vector from the pivot toward the tip. */
  axis: [number, number, number]
}

/** A 3×3 matrix, row by row. */
type M3 = number[]

const I3: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1]

function mul(a: M3, b: M3): M3 {
  const o = new Array(9).fill(0)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c]
  return o
}

function apply(m: M3, x: number, y: number, z: number): [number, number, number] {
  return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]
}

/** Rotation from turn angles in degrees (x first, then y, then z). */
export function rotation([ax, ay, az]: [number, number, number]): M3 {
  const r = Math.PI / 180
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax * r), Math.sin(ax * r), Math.cos(ay * r), Math.sin(ay * r), Math.cos(az * r), Math.sin(az * r)]
  const X = [1, 0, 0, 0, cx, -sx, 0, sx, cx]
  const Y = [cy, 0, sy, 0, 1, 0, -sy, 0, cy]
  const Z = [cz, -sz, 0, sz, cz, 0, 0, 0, 1]
  return mul(Z, mul(Y, X))
}

/** The stretch part of an edit: `length` along the axis, `width` across it, all times `size`. */
export function stretch(axis: [number, number, number], e: PieceEdit): M3 {
  const [a, b, c] = axis
  const along = [a * a, a * b, a * c, b * a, b * b, b * c, c * a, c * b, c * c]
  return along.map((v, i) => e.size * (e.length * v + e.width * (I3[i] - v)))
}

/** A move-turn-stretch: p ↦ L·p + t. */
export interface Affine {
  L: M3
  t: [number, number, number]
}

export function applyAffine(f: Affine, x: number, y: number, z: number): [number, number, number] {
  const [a, b, c] = apply(f.L, x, y, z)
  return [a + f.t[0], b + f.t[1], c + f.t[2]]
}

/**
 * Where every piece ends up. `parents[i]` is the piece piece i is sewn onto
 * (-1 for the body). Returns one move-turn-stretch per piece.
 */
export function poseAll(frames: Frame[], parents: number[], edits: PieceEdit[]): Affine[] {
  const out: (Affine | undefined)[] = new Array(frames.length)
  const turns: M3[] = new Array(frames.length)
  const visiting = new Set<number>()
  const go = (i: number): Affine => {
    const done = out[i]
    if (done) return done
    const { pivot, axis } = frames[i]
    const e = edits[i] ?? NO_EDIT
    const R = rotation(e.turn)
    const M = mul(R, stretch(axis, e))
    const par = parents[i]
    // Own edit: p ↦ M(p − pivot) + pivot + move.
    let base: [number, number, number] = [pivot[0] + e.move[0], pivot[1] + e.move[1], pivot[2] + e.move[2]]
    let parentTurn = I3
    if (par >= 0 && !visiting.has(par)) {
      visiting.add(i)
      // The pivot rides on the parent's surface and the parent's turn carries over.
      const pf = go(par)
      visiting.delete(i)
      parentTurn = turns[par]
      const moved = apply(parentTurn, e.move[0], e.move[1], e.move[2])
      const at = applyAffine(pf, pivot[0], pivot[1], pivot[2])
      base = [at[0] + moved[0], at[1] + moved[1], at[2] + moved[2]]
    }
    const L = mul(parentTurn, M)
    const lp = apply(L, pivot[0], pivot[1], pivot[2])
    const f: Affine = { L, t: [base[0] - lp[0], base[1] - lp[1], base[2] - lp[2]] }
    turns[i] = mul(parentTurn, R)
    out[i] = f
    return f
  }
  return frames.map((_, i) => go(i))
}

/**
 * A piece's shape for writing its pattern: only the stretch matters (moving
 * or turning a piece doesn't change its stitches).
 */
export function stretchMesh(mesh: MeshData, frame: Frame, e: PieceEdit): MeshData {
  if (e.size === 1 && e.length === 1 && e.width === 1) return mesh
  const S = stretch(frame.axis, e)
  const [px, py, pz] = frame.pivot
  const p = mesh.positions
  const out = new Float64Array(p.length)
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = apply(S, p[i] - px, p[i + 1] - py, p[i + 2] - pz)
    out[i] = x + px
    out[i + 1] = y + py
    out[i + 2] = z + pz
  }
  return { positions: out, index: mesh.index }
}

/** Every piece put together into one mesh, for showing. */
export interface Assembly {
  mesh: MeshData
  /** Piece of every triangle. */
  facePiece: Int32Array
  /** The triangle of the original model each triangle came from (-1 for filled-in holes). */
  faceSource: Int32Array
}

/**
 * Put the pieces together where `poses` says. `show` picks which pieces to
 * include (all by default).
 */
export function assemble(
  pieces: { mesh: MeshData; faces: ArrayLike<number> }[],
  poses: Affine[],
  show: (piece: number) => boolean = () => true,
): Assembly {
  let nv = 0
  let nt = 0
  pieces.forEach((p, i) => {
    if (!show(i)) return
    nv += p.mesh.positions.length / 3
    nt += p.mesh.index!.length / 3
  })
  const positions = new Float64Array(nv * 3)
  const index = new Uint32Array(nt * 3)
  const facePiece = new Int32Array(nt)
  const faceSource = new Int32Array(nt)
  let v0 = 0
  let t0 = 0
  pieces.forEach((p, i) => {
    if (!show(i)) return
    const pos = p.mesh.positions
    const idx = p.mesh.index!
    for (let v = 0; v < pos.length / 3; v++) positions.set(applyAffine(poses[i], pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]), (v0 + v) * 3)
    for (let k = 0; k < idx.length; k++) index[t0 * 3 + k] = idx[k] + v0
    for (let t = 0; t < idx.length / 3; t++) {
      facePiece[t0 + t] = i
      faceSource[t0 + t] = t < p.faces.length ? p.faces[t] : -1
    }
    v0 += pos.length / 3
    t0 += idx.length / 3
  })
  return { mesh: { positions, index }, facePiece, faceSource }
}
