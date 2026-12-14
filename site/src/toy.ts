// A finished design, ready to read and to draw: the measured pieces of a real
// model, at one size, with everything the pages ask about it.

import { chartPattern, pointAt, type ChartRound, type Ring } from '../../src/lib/chart'
import { layoutStitches, type Layout } from '../../src/lib/followAlong'
import { DEFAULT_GAUGE, type Gauge, type PatternPiece } from '../../src/lib/pieces'
import { formatRound } from '../../src/lib/stitches'
import type { Measured } from './pipeline'

export type { Gauge, Layout, Ring }
export { DEFAULT_GAUGE }

export interface Line { from: number; to: number; label: string; text: string; notes: string[] }

export interface ToyPiece {
  /** The calculator's name: unique, and used to remember colours. */
  name: string
  /** A better name for it, from the drawing ("Wing"). */
  label?: string
  make: number
  open: boolean
  counts: number[]
  chart: ChartRound[]
  /** The written rounds, e.g. "Rnd 3" + "(sc, inc) x6 (18)". */
  lines: Line[]
  /** Only sc, inc and dec, evenly spread: reads like a classic pattern. */
  plain: boolean
  /** Rounds where the stitches follow the shape instead of repeating. */
  uneven: number
  /** Where it's sewn on. */
  sew?: string
  sewAt?: number
  flat?: boolean
  copies: { readonly layout: Layout; rings: Ring[]; /** Rounds that lie on the model itself (closing rounds and the sewn edge don't). */ onModel: number }[]
}

export interface Toy {
  heightCm: number
  gauge: Gauge
  pieces: ToyPiece[]
  /** What the calculator left out, in words. */
  notes: string[]
  /** What's free to read: one whole small piece, and the first third of every other (see decisions.md). */
  free: { /** The whole one, or -1 if the toy is a single piece. */ whole: number; /** Free rounds of each piece. */ rounds: number[] }
  skill: { word: 'Easy' | 'Intermediate' | 'Complex'; why: string }
  mesh: { positions: Float32Array; index: Uint32Array; /** Which piece each triangle is part of. */ pieceOf: Uint8Array }
  /** The square the preview shows, in cm: the same square the drawing was cropped to. */
  frame: { x: number; y: number; size: number; width: number; height: number; /** Room it needs when turned. */ around: number }
}

/** Blank space around a drawing, as a share of its longest side. The preview uses the same. */
export const MARGIN = 0.1

const uneven = (r: ChartRound) => !!(r.shaped || r.tall || r.shortRows || r.ops.includes('ch'))

function toPiece(p: PatternPiece, gauge: Gauge): ToyPiece {
  const chart = p.chart!
  const lines = chartPattern(chart).map((r): Line => {
    const [label, text] = formatRound(r).split(/: (.*)/)
    return { from: r.from, to: r.to, label, text, notes: chart[r.from - 1].notes ?? [] }
  })
  const rough = chart.filter(uneven).length
  return {
    name: p.name, make: Number(p.note?.match(/make (\d+)/)?.[1] ?? 1), open: !!p.open, counts: p.counts, chart, lines,
    plain: rough === 0, uneven: rough, ...(p.sew ? { sew: p.sew } : {}), ...(p.flat ? { flat: true } : {}), ...(p.sewAt ? { sewAt: p.sewAt } : {}),
    copies: (p.copies ?? [p.rings ?? []]).map((rings) => {
      let layout: Layout | null = null
      return {
        onModel: Math.max(1, Math.min(p.counts.length, rings.filter(Boolean).length) ),
        rings: rings.filter((r): r is Ring => !!r && r.points.length >= 9).map(even),
        // Placing every stitch is slow, so it waits until a 3D view asks for it.
        get layout() { return (layout ??= layoutStitches(chart, rings, gauge.stitchWidth, gauge.rowHeight)) },
      }
    }),
  }
}

/** The same ring with evenly spaced points, so neighbouring rings can be joined into a surface. */
function even(r: Ring): Ring {
  const n = 48
  const points: number[] = []
  const cum: number[] = []
  for (let i = 0; i < n; i++) {
    points.push(...pointAt(r, i / n))
    cum.push((i / n) * r.length)
  }
  return { points, cum, length: r.length, closed: r.closed }
}

/** Share of each piece that is free to read, apart from the one that is free whole. */
const FREE_SHARE = 1 / 3

/** The best whole sample: a plain sewn-on piece with the most shaping in it. */
function pickFree(pieces: ToyPiece[]): Toy['free'] {
  let best = -1, score = -Infinity
  pieces.forEach((p, i) => {
    if (i === 0) return
    const s = (p.plain ? 100 : 0) - p.uneven * 5 + new Set(p.counts).size * 4 + Math.min(p.counts.length, 12)
    if (s > score) { score = s; best = i }
  })
  return { whole: best, rounds: pieces.map((p, i) => (i === best ? p.counts.length : Math.ceil(p.counts.length * FREE_SHARE))) }
}

function skillOf(pieces: ToyPiece[]): Toy['skill'] {
  const rounds = pieces.flatMap((p) => p.chart)
  if (rounds.some((r) => r.shortRows || r.ops.includes('ch'))) return { word: 'Complex', why: 'has openings or short rows' }
  if (rounds.some((r) => r.tall)) return { word: 'Intermediate', why: 'also uses hdc and dc' }
  return { word: 'Easy', why: 'sc, inc and dec only' }
}

/** The toy's surface, made from its rounds (so it's the shape this pattern gives, not the AI's). */
function skinOf(pieces: ToyPiece[]): Toy['mesh'] {
  const positions: number[] = []
  const index: number[] = []
  const pieceOf: number[] = []
  pieces.forEach((p, which) => {
    for (const { rings } of p.copies) {
      const base = positions.length / 3
      const n = rings[0].points.length / 3
      for (const r of rings) positions.push(...r.points)
      for (let k = 0; k + 1 < rings.length; k++)
        for (let i = 0; i < n; i++) {
          const a = base + k * n + i, b = base + k * n + ((i + 1) % n)
          index.push(a, b, a + n, b, b + n, a + n)
        }
      // Close the magic ring, and the far end of a closed piece.
      for (const k of p.open ? [0] : [0, rings.length - 1]) {
        const middle = positions.length / 3
        const c = [0, 1, 2].map((j) => rings[k].points.reduce((s, v, i) => (i % 3 === j ? s + v : s), 0) / n)
        positions.push(...c)
        for (let i = 0; i < n; i++) index.push(middle, base + k * n + ((i + 1) % n), base + k * n + i)
      }
      while (pieceOf.length < index.length / 3) pieceOf.push(which)
    }
  })
  return { positions: new Float32Array(positions), index: new Uint32Array(index), pieceOf: new Uint8Array(pieceOf) }
}

export function buildToy(m: Measured, heightCm: number, gauge: Gauge): Toy {
  const b = [Infinity, -Infinity, Infinity, -Infinity]
  let reach = 0
  for (let i = 0; i < m.positions.length; i += 3) {
    reach = Math.max(reach, Math.hypot(m.positions[i], m.positions[i + 2]))
    b[0] = Math.min(b[0], m.positions[i]); b[1] = Math.max(b[1], m.positions[i])
    b[2] = Math.min(b[2], m.positions[i + 1]); b[3] = Math.max(b[3], m.positions[i + 1])
  }
  const width = b[1] - b[0], height = b[3] - b[2]
  const pieces = m.pieces.map((p) => toPiece(p, gauge))
  return {
    mesh: skinOf(pieces),
    heightCm, gauge, pieces, notes: m.warnings, free: pickFree(pieces), skill: skillOf(pieces),
    frame: { x: (b[0] + b[1]) / 2, y: (b[2] + b[3]) / 2, size: Math.max(width, height) * (1 + 2 * MARGIN), width, height, around: reach * 2 * (1 + MARGIN) },
  }
}

export const nameOf = (p: ToyPiece) => p.label ?? p.name
export const pieceLabel = (p: ToyPiece) => (p.make > 1 ? `${nameOf(p)} (make ${p.make})` : nameOf(p))

/** The same toy with better names for its parts. */
export function withLabels(toy: Toy, labels: Record<string, string> = {}): Toy {
  const widest = Math.max(...toy.pieces[0].counts)
  const name = (p: ToyPiece, i: number) => {
    const l: string | undefined = labels[p.name]
    // A little lump on the back is sometimes taken for a second body or a head. Nobody should go looking for that.
    return i > 0 && /\b(body|torso|head)\b/i.test(l ?? p.name) && Math.max(...p.counts) < 0.4 * widest ? 'Small piece' : l
  }
  const uses: Record<string, number> = {}
  toy.pieces.forEach((p, i) => { const l = name(p, i); if (l) uses[l] = (uses[l] ?? 0) + 1 })
  const seen: Record<string, number> = {}
  return {
    ...toy,
    pieces: toy.pieces.map((p, i) => {
      const l = name(p, i)
      if (!l) return p
      seen[l] = (seen[l] ?? 0) + 1
      return { ...p, label: uses[l] > 1 ? `${l} ${seen[l]}` : l }
    }),
  }
}
export const pieceTotal = (t: Toy) => t.pieces.reduce((n, p) => n + p.make, 0)

/** One moment of the toy being made: pieces before `piece` are finished, and `piece` has `round` rounds. */
export interface Making { piece: number; round: number }

/** Every moment of the toy being made, body first, and how long each one shows (about 9 seconds in all). */
export function makingOf(toy: Toy): (Making & { ms: number })[] {
  const rounds = (i: number) => Math.max(...toy.pieces[i].copies.map((c) => c.onModel))
  // Long pieces get more time, but not so much that the small ones flash past.
  const share = toy.pieces.map((_, i) => Math.sqrt(rounds(i)))
  const total = share.reduce((a, b) => a + b, 0)
  return toy.pieces.flatMap((_, piece) =>
    Array.from({ length: rounds(piece) }, (_, k) => ({ piece, round: k + 1, ms: (9000 * share[piece]) / total / rounds(piece) })))
}

/** Stuff it or not: a flat piece isn't, and a 6-stitch tube is too narrow. */
export const howToStuff = (p: ToyPiece) =>
  p.name === 'Hat' ? "Don't stuff it: the head fills it." :
  Math.max(...p.counts) <= 6 ? "Don't stuff it: it's too narrow." : p.flat ? "Don't stuff it." : Math.max(...p.counts) <= 12 ? 'Stuff it lightly, not right up to the edge.' : 'Stuff it, but not right up to the edge.'

/** What to do after the last round. */
export const finishText = (p: ToyPiece) =>
  p.open ? `Fasten off, leaving a long tail for sewing. ${howToStuff(p)} ${p.sew ?? 'Sew on.'}` : 'Stuff, close the last stitches and fasten off.'

/** Can this be sold as it is? If not, the page says a person needs to look first. */
export const needsPerson = (t: Toy) => t.pieces.length === 0 || t.pieces.length > 14 || t.pieces[0].counts.length < 6
