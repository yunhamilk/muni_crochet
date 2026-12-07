// The finishing touches on a piece's rounds, after the stitch counts and the
// places for the incs and decs are worked out (chart.ts):
//
// 1. Openings. Where another piece is sewn on (an arm on the body) the body
//    leaves a slot: in one round, chain across and skip the same number of
//    stitches ("ch 6, skip 6"); next round goes into the chains as usual.
//    The chains and the skipped stitches open into a hole about twice the
//    slot long, for the arm's open end to be sewn round.
//
// 2. Stitch heights. Rounds are spaced so the tightest side of the piece
//    (a belly) is one sc high. Where rounds are farther apart (round a curved
//    back) taller stitches fill the gap: hdc (about 1½ sc high), dc (about 2).
//    Where even dc isn't enough, short rows over just that stretch (back and
//    forth, 2 rows each time) add the extra height.

import { fakeAt, nearestFraction, pointAt, stitchesMade, stitchesUsed, type ChartRound, type Op, type Ring, type ShortRows, type Tall } from './chart'

/** How tall each stitch is, in sc rows. */
export const TALL_HEIGHT: Record<Tall, number> = { sc: 1, hdc: 1.5, dc: 2 }
const TALLS: Tall[] = ['sc', 'hdc', 'dc']
/** Short rows go in pairs (there and back), so you end up going the right way. */
const PASS_CHOICES = [2, 4]
/**
 * Turning back and forth is fiddly, so short rows are a last resort: only
 * where the rounds are at least this many sc rows apart (a dc would leave
 * the fabric 1½ rows short). Below that, dc and a little stretch do.
 */
const SHORT_ROWS_FROM = 3.5
/** A short-row patch narrower than this many stitches isn't worth it (dc and a little stretch instead). */
const MIN_SHORT_ROW_STITCHES = 4
/** Smooth the measured heights over this many stitches each side (one odd gap shouldn't change the stitch). */
const SMOOTH = 2

/** Where another piece is sewn on, found on this piece. */
export interface Opening {
  /** Round (index) whose ring runs through the middle of it. */
  round: number
  /** Where along that ring (0–1 from the seam). */
  u: number
  /** How far round the hole is, cm. */
  size: number
  /** The piece sewn on there, e.g. "Arm". */
  name: string
}

/**
 * The rounds with openings, stitch heights and short rows added, and their
 * text rewritten. `rings[k]` is round k's ring (null or missing where unknown).
 */
export function finishChart(chart: ChartRound[], rings: (Ring | null)[], openings: Opening[], stitchWidth: number, rowHeight: number): ChartRound[] {
  const out = chart.map((r) => ({ ...r, ops: [...r.ops] }))
  for (const o of openings) addOpening(out, o, stitchWidth, rowHeight)
  for (let k = 1; k < out.length; k++) addHeights(out[k], rings[k - 1] ?? null, rings[k] ?? null, rowHeight)
  for (const r of out) r.text = roundText(r)
  return out
}

// ---------------------------------------------------------------------------
// 1. Openings.

function addOpening(chart: ChartRound[], o: Opening, stitchWidth: number, rowHeight: number) {
  // The round through the middle of the hole if there's room there, else a
  // neighbor (the hole spans a few rounds), else just say where it goes.
  const across = o.size / Math.PI / rowHeight // rounds the hole spans
  const tries = [0, 1, -1, 2, -2].filter((k) => Math.abs(k) <= Math.max(0, across / 2 - 0.5))
  for (const k of tries) if (slot(chart, o.round + k, o, stitchWidth)) return
  if (chart[o.round]) note(chart[o.round], `Sew the ${o.name.toLowerCase()} on around here.`)
}

/** Chain across and skip, in round `k`, for opening `o`. False (and nothing changed) if there's no room. */
function slot(chart: ChartRound[], k: number, o: Opening, stitchWidth: number): boolean {
  const r = chart[k]
  if (!r) return false
  const prev = stitchesUsed(r.ops)
  // The slot opens into a hole about twice its length round.
  const n = Math.round(o.size / (2 * stitchWidth))
  if (k === 0 || n < 2 || n > Math.floor(prev / 2)) return false
  // The ops whose stitches of the round before are under the slot.
  const starts: number[] = []
  let used = 0
  for (const op of r.ops) {
    starts.push(used)
    used += op === 'dec' ? 2 : 1
  }
  const mid = o.u * prev
  const from = Math.max(0, Math.min(prev - n, Math.round(mid - n / 2)))
  const inSlot = r.ops.map((_, i) => starts[i] >= from && starts[i] < from + n)
  const a = inSlot.indexOf(true)
  const b = inSlot.lastIndexOf(true)
  if (a < 0) return false
  const win = r.ops.slice(a, b + 1)
  // Another opening already there (two legs side by side): just say where this one goes.
  if (win.includes('ch') || r.ops[a - 1] === 'ch' || r.ops[b + 1] === 'ch') return false
  const u = stitchesUsed(win)
  let diff = stitchesMade(win) - u // incs (or decs) that were in the slot, to move just past it
  const ops: Op[] = [...r.ops.slice(0, a), ...new Array<Op>(u).fill('ch'), ...r.ops.slice(b + 1)]
  // Half just after the slot and half just before it, so the stitches
  // either side don't get pushed round (they'd lean over the ones below).
  let after = a + u
  let before = a - 1
  let side = 0
  while (diff !== 0 && (after < ops.length || before >= 0)) {
    if (after < ops.length && (side === 0 || before < 0)) {
      const d = moveOne(ops, after++, diff)
      if (d !== diff) side = 1
      diff = d
    } else {
      const len = ops.length
      const d = moveOne(ops, before--, diff)
      if (ops.length < len) after-- // a dec joined two ops before the slot
      if (d !== diff) side = 0
      diff = d
    }
  }
  if (diff !== 0) return false // nowhere to move them
  r.ops = ops
  note(r, `The chains leave an opening for the ${o.name.toLowerCase()}: don't work into the ${u} stitches under them.`)
  const next = chart[k + 1]
  if (next) note(next, `Work into the chains over the ${o.name.toLowerCase()} opening as if they were stitches. Later, sew the ${o.name.toLowerCase()}'s open end around the opening.`)
  return true
}

/** Turn one sc at `i` into an inc (diff > 0) or two into a dec (diff < 0), if they're there; returns what's left to move. */
function moveOne(ops: Op[], i: number, diff: number): number {
  if (diff > 0 && ops[i] === 'sc') {
    ops[i] = 'inc'
    return diff - 1
  }
  if (diff < 0 && ops[i] === 'sc' && ops[i + 1] === 'sc') {
    ops.splice(i, 2, 'dec')
    return diff + 1
  }
  return diff
}

function note(r: ChartRound, text: string) {
  // Two legs side by side give the same note: say it once.
  if (!r.notes?.includes(text)) r.notes = [...(r.notes ?? []), text]
}

// ---------------------------------------------------------------------------
// 2. Stitch heights.

function addHeights(r: ChartRound, prev: Ring | null, ring: Ring | null, rowHeight: number) {
  if (!prev || !ring || r.ops.length === 0) return
  // How far this round sits from the round before, at each op, in sc rows.
  const want: number[] = []
  let made = 0
  const dist = { d: 0 }
  for (const op of r.ops) {
    const n = op === 'inc' ? 2 : 1
    const u = (made + n / 2) / r.count
    const p = pointAt(ring, u)
    nearestFraction(prev, p, dist)
    // Over a filled-in hole (where a piece is sewn on) the gap means nothing: plain sc.
    want.push(fakeAt(ring, u) || fakeAt(prev, nearestFraction(prev, p)) ? NaN : dist.d / rowHeight)
    made += n
  }
  const h = smooth(want)
  // The nearest height you can make with one stitch; only where that's far
  // too short, short rows under it too.
  const passes: number[] = []
  const tall: Tall[] = []
  h.forEach((x, i) => {
    let best: [number, Tall, number] = [0, 'sc', Infinity]
    for (const p of x >= SHORT_ROWS_FROM ? [0, ...PASS_CHOICES] : [0])
      for (const t of TALLS) {
        const err = Math.abs(p + TALL_HEIGHT[t] - x)
        // Ties go to fewer short rows, then shorter stitches (both listed in that order).
        if (err < best[2] - 1e-9) best = [p, t, err]
      }
    passes.push(r.ops[i] === 'ch' ? 0 : best[0])
    tall.push(r.ops[i] === 'ch' ? 'sc' : best[1])
  })
  // Short rows over a stretch of stitches; a stretch too short gets dc instead.
  const shortRows: ShortRows[] = []
  for (let i = 0; i < passes.length; ) {
    if (passes[i] === 0) {
      i++
      continue
    }
    let j = i
    while (j + 1 < passes.length && passes[j + 1] === passes[i]) j++
    if (stitchesUsed(r.ops.slice(i, j + 1)) >= MIN_SHORT_ROW_STITCHES) shortRows.push({ from: i, to: j, passes: passes[i] })
    else for (let q = i; q <= j; q++) tall[q] = 'dc'
    i = j + 1
  }
  if (tall.some((t) => t !== 'sc')) r.tall = tall
  if (shortRows.length) r.shortRows = shortRows
}

/** Average with the neighbors (going round). Unknown (NaN) ones are left out, and count as one sc row themselves. */
function smooth(x: number[]): number[] {
  const n = x.length
  return x.map((xi, i) => {
    if (Number.isNaN(xi)) return 1
    let s = 0
    let c = 0
    for (let k = -SMOOTH; k <= SMOOTH; k++) {
      if (n <= 2 * SMOOTH && k !== 0) continue
      const v = x[(((i + k) % n) + n) % n]
      if (Number.isNaN(v)) continue
      s += v
      c++
    }
    return s / c
  })
}

// ---------------------------------------------------------------------------
// Writing it out.

/** What one op is called, given its stitch height: "sc", "hdc", "inc", "hdc inc", "dc2tog", "ch". */
export function opLabel(op: Op, tall: Tall = 'sc'): string {
  if (op === 'ch') return 'ch'
  if (op === 'sc') return tall
  if (op === 'inc') return tall === 'sc' ? 'inc' : `${tall} inc`
  return tall === 'sc' ? 'dec' : `${tall}2tog`
}

/**
 * The written round, e.g. "sc 8, hdc 4, hdc inc, ch 6 (skip 6), sc 10".
 * Plain rounds (all sc, no openings or short rows) keep the usual short
 * form, "(sc 2, inc) x6".
 */
export function roundText(r: ChartRound): string {
  if (!r.tall && !r.shortRows && !r.ops.includes('ch')) return r.text
  const parts: string[] = []
  const tall = r.tall ?? r.ops.map(() => 'sc' as Tall)
  const sr = new Map((r.shortRows ?? []).map((s) => [s.from, s]))
  for (let i = 0; i < r.ops.length; ) {
    const s = sr.get(i)
    if (s) parts.push(`[${s.passes} short rows over the next ${stitchesUsed(r.ops.slice(s.from, s.to + 1))} st]`)
    const label = opLabel(r.ops[i], tall[i])
    let j = i
    // A run of the same stitch, not running into a short-row patch.
    while (j + 1 < r.ops.length && opLabel(r.ops[j + 1], tall[j + 1]) === label && !sr.has(j + 1)) j++
    const n = j - i + 1
    if (r.ops[i] === 'ch') parts.push(`ch ${n} (skip ${n})`)
    else if (r.ops[i] === 'sc') parts.push(n === 1 ? label : `${label} ${n}`)
    else parts.push(n === 1 ? label : `${label} x${n}`)
    i = j + 1
  }
  return parts.join(', ')
}

