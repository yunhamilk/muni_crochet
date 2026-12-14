// From a 3D model (already standing up and sized in cm) to crochet pieces.
//
// 1. Cut the model into thin horizontal slices.
// 2. In each slice, find every separate outline (two legs = two outlines).
// 3. Follow each outline from slice to slice. When outlines join or split,
//    that's where one piece ends and another begins (leg → body, head → ear).
// 4. Each followed outline becomes a piece, written from its closed end (where
//    the magic ring goes), so ears are worked from the tip down.
// 5. Rounds are spaced one row-height apart ALONG THE SURFACE, not straight up.
//    Near a flat top or bottom the surface runs sideways, and real crochet
//    rounds there are flat increase rounds (6, 12, 18...). Spacing by height
//    alone would skip those and jump straight from 6 to 48 stitches.

import type { ChartRound, Ring } from './chart'
import { crossSections, loopInside, loopsOverlap, type Loop } from './crossSection'
import { meshHeightRange, type MeshData } from './slice'
import { MAGIC_RING, stitchCountsFromCircumferences } from './stitches'

/** Size of one single crochet stitch, in cm. */
export interface Gauge {
  stitchWidth: number
  rowHeight: number
}

export const DEFAULT_GAUGE: Gauge = { stitchWidth: 0.5, rowHeight: 0.45 }

/** Same shape as the Pattern stage's Piece. */
export interface PatternPiece {
  name: string
  counts: number[]
  note?: string
  /** Left open at the end to stuff and sew on (no closing decreases). */
  open?: boolean
  /** Every round's stitches, from the seam (see chart.ts). */
  chart?: ChartRound[]
  /** Every round's ring on the 3D piece (null or missing where unknown), for Follow Along. */
  rings?: (Ring | null)[]
  /** The rings of every copy of a "make 2" piece (the first is `rings`). */
  copies?: (Ring | null)[][]
  /** Where it's sewn on, e.g. "Sew onto the body over rounds 24 to 30." (classic style only). */
  sew?: string
  /** The round of the piece it's sewn to where its middle goes (the lowest copy), for putting the sewing in order. */
  sewAt?: number
  /** A flat piece (an ear, a wing): not stuffed, pressed flat before sewing on. */
  flat?: boolean
}

export interface PatternResult {
  pieces: PatternPiece[]
  warnings: string[]
  /** Most separate outlines found at any one height (1 = a single simple shape). */
  maxLoops: number
}

/** One outline followed up through the slices. */
interface Track {
  ys: number[]
  lengths: number[]
  startsAtJoin: boolean // bottom end attaches to another piece
  endsAtJoin: boolean // top end attaches to another piece
  last: Loop
}

/** Slices per row height. More = finer tracking of where parts join. */
const SLICES_PER_ROW = 4
/** Outlines shorter than this many stitches are ignored as noise. */
const MIN_LOOP_STITCHES = 3
/** A part needs at least this many rounds to become its own piece. */
const MIN_PIECE_ROUNDS = 2
/** "Clearly bigger" when deciding which outline carries on at a join. */
const DOMINANT = 1.5

/**
 * `tidy` rounds stitch counts to multiples of 6, like most published patterns
 * (6 evenly spaced increases or decreases per round). Off = follow the shape exactly.
 */
export function patternFromMesh(mesh: MeshData, gauge: Gauge = DEFAULT_GAUGE, tidy = true): PatternResult {
  const warnings: string[] = []
  const [lo, hi] = meshHeightRange(mesh)
  const step = gauge.rowHeight / SLICES_PER_ROW
  const n = Math.max(1, Math.round((hi - lo) / step))
  const h = (hi - lo) / n
  const ys = Array.from({ length: n }, (_, i) => lo + h * (i + 0.5))
  const minLen = MIN_LOOP_STITCHES * gauge.stitchWidth

  let hollow = false
  const slices = crossSections(mesh, ys).map((loops) => {
    const big = loops.filter((l) => l.length >= minLen)
    // An outline inside another one is a hollow or a hole; crochet can't follow it.
    const outer = big.filter((l) => !big.some((o) => o !== l && o.length > l.length && loopInside(l, o)))
    if (outer.length < big.length) hollow = true
    return outer
  })
  if (hollow) warnings.push('Some heights have an outline inside another (the model is hollow or has a hole). Inner outlines were ignored.')

  const tracks = followOutlines(slices, ys, gauge.stitchWidth)
  const maxLoops = Math.max(0, ...slices.map((l) => l.length))

  // Turn each track into rounds, starting from its closed end.
  type Raw = { tys: number[]; lens: number[]; circs: number[]; reverse: boolean; openEnd: boolean; mid: number; size: number }
  const raws: Raw[] = []
  let dropped = 0
  for (const t of tracks) {
    // Reverse parts that are closed only at the top (ears): start at the tip.
    const reverse = t.startsAtJoin && !t.endsAtJoin
    const tys = reverse ? [...t.ys].reverse() : t.ys
    const lens = reverse ? [...t.lengths].reverse() : t.lengths
    const closedStart = reverse ? !t.endsAtJoin : !t.startsAtJoin
    const circs = resampleAlongSurface(tys, lens, closedStart, h, gauge.rowHeight)
    if (circs.length < MIN_PIECE_ROUNDS) {
      dropped++
      continue
    }
    raws.push({
      tys, lens, circs, reverse,
      openEnd: reverse ? t.startsAtJoin : t.endsAtJoin,
      mid: (t.ys[0] + t.ys[t.ys.length - 1]) / 2,
      size: circs.reduce((a, b) => a + b, 0),
    })
  }
  if (dropped > 0) warnings.push(`${dropped} tiny bump${dropped > 1 ? 's were' : ' was'} too small to crochet and left out.`)
  if (raws.length === 0) return { pieces: [], warnings: [...warnings, 'The model is too small for this gauge. Make it taller.'], maxLoops }
  if (maxLoops > 1)
    warnings.push(
      'At some heights this model has more than one separate part (like legs or ears). ' +
        'It has been split into separate pieces to crochet and sew together. Check the split makes sense.',
    )

  // The main piece is the one with the most stitches; the others are named by where they sit.
  raws.sort((a, b) => b.size - a.size)
  const main = raws[0]
  // The main body always starts from a magic ring, even where legs join it from
  // below: give it a flat base of increase rounds out to its first outline.
  // Right at a join the outline wraps around the tops of the legs too (a
  // figure-8 that's longer than the body), so skip slices while they shrink.
  let skip = 0
  while (skip < main.lens.length - 2 && main.lens[skip + 1] < main.lens[skip]) skip++
  main.circs = resampleAlongSurface(main.tys.slice(skip), main.lens.slice(skip), true, h, gauge.rowHeight)
  const mainMid = main.mid
  const band = (hi - lo) * 0.15
  const named = raws.map((r, i) => {
    // The main body is always closed so the other pieces can be sewn onto it.
    const openEnd = i > 0 && r.openEnd
    const exact = stitchCountsFromCircumferences(r.circs, gauge.stitchWidth)
    let counts = tidy ? tidyCounts(exact) : exact
    if (!openEnd) counts = closeOff(counts, tidy ? 6 : 1)
    const kind = i === 0 ? 'Main body' : r.mid < mainMid - band ? 'Lower part' : r.mid > mainMid + band ? 'Upper part' : 'Side part'
    const note = [r.reverse && i > 0 ? 'worked from the tip down' : '', openEnd ? 'leave the last round open, stuff, and sew on' : '']
      .filter(Boolean)
      .join('; ')
    return { kind, counts, note }
  })

  // Matching pieces (left and right leg) become one piece with "make 2".
  const merged: { kind: string; counts: number[]; note: string; times: number }[] = []
  for (const p of named) {
    const twin = merged.find((m) => m.kind === p.kind && m.kind !== 'Main body' && similar(m.counts, p.counts))
    if (twin) twin.times++
    else merged.push({ ...p, times: 1 })
  }
  const seen: Record<string, number> = {}
  const pieces = merged.map((m) => {
    const total = merged.filter((o) => o.kind === m.kind).length
    seen[m.kind] = (seen[m.kind] ?? 0) + 1
    const name = total > 1 ? `${m.kind} ${seen[m.kind]}` : m.kind
    const note = [m.times > 1 ? `make ${m.times}` : '', m.note].filter(Boolean).join('; ')
    return note ? { name, counts: m.counts, note } : { name, counts: m.counts }
  })
  return { pieces, warnings, maxLoops }
}

/**
 * Follow outlines from slice to slice (bottom to top). Outlines in neighboring
 * slices belong together when their boxes overlap.
 */
function followOutlines(slices: Loop[][], ys: number[], margin: number): Track[] {
  const done: Track[] = []
  let active: Track[] = []
  slices.forEach((loops, r) => {
    const parents = loops.map((c) => active.filter((t) => loopsOverlap(t.last, c, margin)))
    const children = active.map((t) => loops.filter((c) => loopsOverlap(t.last, c, margin)))
    const next: Track[] = []
    const continued = new Set<Track>()

    loops.forEach((c, ci) => {
      const ps = parents[ci]
      let track: Track | undefined
      if (ps.length === 1) {
        const p = ps[0]
        const kids = children[active.indexOf(p)]
        // One outline splits into several going up (head → ears): the clearly
        // biggest one carries on, the others start new pieces.
        const dominant = kids.length === 1 || kids[1].length * DOMINANT < kids[0].length // kids are biggest first
        if (kids[0] === c && dominant) track = p
        else if (!dominant) p.endsAtJoin = true
      } else if (ps.length > 1) {
        // Several outlines join going up (legs → body). If one is clearly the
        // biggest it carries on (arm joins body); otherwise all of them end here.
        const sorted = [...ps].sort((a, b) => b.last.length - a.last.length)
        if (sorted[1].last.length * DOMINANT < sorted[0].last.length) track = sorted[0]
        for (const p of ps) if (p !== track) p.endsAtJoin = true
      }
      if (track && !continued.has(track)) {
        continued.add(track)
        track.ys.push(ys[r])
        track.lengths.push(c.length)
        track.last = c
        next.push(track)
      } else {
        next.push({ ys: [ys[r]], lengths: [c.length], startsAtJoin: ps.length > 0, endsAtJoin: false, last: c })
      }
    })
    for (const t of active) if (!continued.has(t)) done.push(t)
    active = next
  })
  return [...done, ...active]
}

/**
 * Given outline lengths at evenly spaced heights (in working order), return
 * the circumference at every round, with rounds `rowHeight` apart measured along
 * the surface (as if walking up the side of the toy), not straight up.
 *
 * `closedStart`: the piece starts from a point (magic ring), so the surface
 * first runs out from the center to the first outline.
 */
export function resampleAlongSurface(
  ys: number[], lengths: number[], closedStart: boolean, sliceGap: number, rowHeight: number,
): number[] {
  const radius = (l: number) => l / (2 * Math.PI)
  // Surface distance from the start to each outline.
  const s: number[] = []
  const L: number[] = []
  if (closedStart) {
    s.push(0)
    L.push(0)
  }
  ys.forEach((y, i) => {
    if (i === 0) s.push(closedStart ? Math.hypot(sliceGap / 2, radius(lengths[0])) : 0)
    else s.push(s[s.length - 1] + Math.hypot(y - ys[i - 1], radius(lengths[i]) - radius(lengths[i - 1])))
    L.push(lengths[i])
  })
  const total = s[s.length - 1]
  const rounds = Math.max(1, Math.round(total / rowHeight))
  const out: number[] = []
  let j = 0
  for (let k = 1; k <= rounds; k++) {
    const target = (k * total) / rounds
    while (j < s.length - 2 && s[j + 1] < target) j++
    const f = s[j + 1] > s[j] ? (target - s[j]) / (s[j + 1] - s[j]) : 1
    out.push(L[j] + Math.min(1, Math.max(0, f)) * (L[j + 1] - L[j]))
  }
  return out
}

/** Round up to a multiple of `step`. */
const roundUpTo = (n: number, step: number) => Math.ceil(n / step) * step

/**
 * Add decrease rounds until only 6 stitches are left (a flat closed end).
 * Each round at most halves the count; with step 6 counts stay multiples of 6.
 */
export function closeOff(counts: number[], step = 1): number[] {
  const out = [...counts]
  while (out[out.length - 1] > MAGIC_RING)
    out.push(Math.max(MAGIC_RING, roundUpTo(Math.ceil(out[out.length - 1] / 2), step)))
  return out
}

/**
 * Snap counts to multiples of 6 so every change is a full round of 6 (or 12, 18...)
 * evenly spaced incs/decs, still never more than doubling or halving per round.
 */
export function tidyCounts(counts: number[]): number[] {
  const out: number[] = []
  for (const c of counts) {
    if (out.length === 0) {
      out.push(c)
      continue
    }
    const prev = out[out.length - 1]
    // Ignore wobbles smaller than most of a 6-stitch step, so a noisy surface
    // doesn't give "inc 6" then "dec 6" on the next round.
    let n = Math.abs(c - prev) < 4 ? prev : Math.max(MAGIC_RING, Math.round(c / 6) * 6)
    n = Math.min(n, prev * 2)
    n = Math.max(n, Math.ceil(prev / 2))
    out.push(n)
  }
  return out
}

/** Same number of rounds and every round within 10% (or 1 stitch). */
function similar(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= Math.max(1, 0.1 * x))
}
