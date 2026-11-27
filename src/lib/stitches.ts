// Stitch math: turn a list of stitch counts (one per round) into a written
// crochet pattern in standard US notation, e.g. "Rnd 3: (sc, inc) x6 (18)".
//
// Vocabulary:
//   sc  = single crochet (1 stitch in, 1 stitch out)
//   inc = 2 sc in the same stitch (1 stitch in, 2 out)
//   dec = sc 2 together (2 stitches in, 1 out)

/** Stitch count of the magic ring that starts most amigurumi pieces. */
export const MAGIC_RING = 6

/**
 * Turn measured circumferences (one per round, bottom to top) into stitch counts.
 * Enforces the rules real crochet must follow:
 *  - a closed piece starts with a 6-stitch magic ring,
 *  - a round can at most double (every stitch an inc),
 *  - a round can at most halve (every pair a dec),
 *  - never fewer than 6 stitches (or it can't be closed neatly).
 */
export function stitchCountsFromCircumferences(circumferences: number[], stitchWidth: number): number[] {
  const counts: number[] = []
  for (const c of circumferences) {
    let n = Math.max(MAGIC_RING, Math.round(c / stitchWidth))
    if (counts.length === 0) n = MAGIC_RING
    else {
      const prev = counts[counts.length - 1]
      n = Math.min(n, prev * 2)
      n = Math.max(n, Math.ceil(prev / 2))
    }
    counts.push(n)
  }
  return counts
}

/** "sc", "sc 2", ... ("sc 0" means nothing, so it returns null). */
function scRun(n: number): string | null {
  if (n <= 0) return null
  return n === 1 ? 'sc' : `sc ${n}`
}

/** One repeat unit: some plain sc, then one inc or dec. */
function unit(plain: number, change: 'inc' | 'dec'): string {
  const sc = scRun(plain)
  return sc ? `(${sc}, ${change})` : change
}

/**
 * Split `total` stitches into `groups` groups as evenly as possible.
 * Returns run-length pairs: [groupSize, howManyGroups][].
 */
function evenGroups(total: number, groups: number): [number, number][] {
  const small = Math.floor(total / groups)
  const bigCount = total % groups
  const out: [number, number][] = []
  if (groups - bigCount > 0) out.push([small, groups - bigCount])
  if (bigCount > 0) out.push([small + 1, bigCount])
  return out
}

/**
 * The instruction body for going from `prev` stitches to `next` stitches
 * (without the "Rnd N:" prefix or the "(count)" suffix).
 */
export function roundBody(prev: number, next: number): string {
  if (next === prev) return 'sc around'
  const change: 'inc' | 'dec' = next > prev ? 'inc' : 'dec'
  const k = Math.abs(next - prev) // number of incs or decs
  // Each inc uses 1 stitch of the previous round, each dec uses 2.
  const used = change === 'inc' ? 1 : 2
  if (change === 'dec' && k * 2 > prev) throw new Error(`Can't go from ${prev} to ${next}: too many decreases`)
  if (change === 'inc' && k > prev) throw new Error(`Can't go from ${prev} to ${next}: too many increases`)

  // Spread the k changes over the previous round: k groups, each ending in one inc/dec.
  const parts = evenGroups(prev, k).map(([size, times]) => {
    const u = unit(size - used, change)
    return times === 1 ? u.replace(/^\((.*)\)$/, '$1') : `${u} x${times}`
  })
  return parts.join(', ')
}

export interface PatternRound {
  /** First and last round numbers (equal unless identical rounds were merged). */
  from: number
  to: number
  text: string
  count: number
}

/**
 * Write out a whole piece. Consecutive "sc around" rounds are merged
 * ("Rnd 7-9: sc around (36)") like most published patterns do.
 */
export function writePattern(counts: number[]): PatternRound[] {
  const rounds: PatternRound[] = []
  counts.forEach((count, i) => {
    const n = i + 1
    if (i === 0) {
      rounds.push({ from: 1, to: 1, count, text: `${count} sc in magic ring` })
      return
    }
    const text = roundBody(counts[i - 1], count)
    const last = rounds[rounds.length - 1]
    if (text === 'sc around' && last.text === 'sc around' && last.count === count) last.to = n
    else rounds.push({ from: n, to: n, count, text })
  })
  return rounds
}

export function formatRound(r: PatternRound): string {
  const label = r.from === r.to ? `Rnd ${r.from}` : `Rnd ${r.from}-${r.to}`
  return `${label}: ${r.text} (${r.count})`
}

export function formatPattern(counts: number[]): string[] {
  return writePattern(counts).map(formatRound)
}
