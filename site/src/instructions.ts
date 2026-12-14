// A round in plain words, for Follow Along.

import { howToStuff, nameOf, type Toy, type ToyPiece } from './toy'

export interface Told {
  /** What to do, in a sentence or two. */
  words: string
  /** How many times the part in brackets is worked, if it repeats. */
  repeats: number
  /** Which how-tos this round needs, the new one first. */
  needs: ('ring' | 'inc' | 'dec' | 'sc')[]
  /** Something to do or check in this round. */
  note?: string
  /** Where this round is in a run of identical ones. */
  run?: string
}

export function tell(p: ToyPiece, round: number): Told {
  const { text } = p.chart[round - 1]
  const count = p.counts[round - 1], before = p.counts[round - 2] ?? 0
  const line = p.lines.find((l) => l.from <= round && round <= l.to)!
  const run = line.to > line.from ? `Round ${round - line.from + 1} of ${line.to - line.from + 1} the same (rounds ${line.from} to ${line.to})` : undefined
  const base = { repeats: 0, note: noteFor(p, round), run }
  if (round === 1) return { ...base, words: `Make a magic ring and work ${count} single crochet (sc) into it.`, needs: ['ring', 'sc'] }
  if (text === 'sc around') return { ...base, words: `1 sc in each of the ${count} stitches.`, needs: ['sc'] }
  const m = text.match(/^\(sc(?: (\d+))?, (inc|dec)\) x(\d+)$/)
  if (m) {
    const n = Number(m[1] ?? 1), times = Number(m[3])
    const plain = n === 1 ? '1 sc in the next stitch' : `1 sc in each of the next ${n} stitches`
    const change = m[2] === 'inc' ? '2 sc in the one after (inc)' : 'join the next 2 stitches into 1 (dec)'
    return { ...base, words: `${plain}, then ${change}. Do this ${times} times.`, repeats: times, needs: [m[2] as 'inc' | 'dec', 'sc'] }
  }
  const all = text.match(/^(inc|dec) x(\d+)$/)
  if (all) {
    const inc = all[1] === 'inc'
    const whole = Number(all[2]) * (inc ? 1 : 2) === before
    return {
      ...base, repeats: Number(all[2]), needs: [inc ? 'inc' : 'dec', 'sc'],
      words: inc ? `2 sc in ${whole ? 'every stitch' : 'each stitch'} (inc), ${all[2]} times.` : `Join 2 stitches into 1 (dec), ${all[2]} times.`,
    }
  }
  return { ...base, words: 'Work the steps in order, from the marker.', needs: text.includes('inc') ? ['inc', 'sc'] : text.includes('dec') ? ['dec', 'sc'] : ['sc'] }
}

function noteFor(p: ToyPiece, round: number): string | undefined {
  if (round === 2) return 'Work in a spiral: no joining, no turning. Move the marker up to the first stitch of every round.'
  // Closed pieces: the last chance to get the stuffing in.
  if (!p.open && round > 1) {
    const last = p.counts.length
    // Start while a hand still fits: 36 stitches, or sooner on a small piece.
    const open = Math.min(36, Math.max(18, Math.round((0.6 * Math.max(...p.counts)) / 6) * 6))
    const shut = p.counts.findIndex((c, i) => i > last / 2 && c <= open)
    if (shut + 1 === round) return 'After this round, start stuffing. If you use safety eyes, fix them on first: Sew it up shows how to find the front. Top up the stuffing every few rounds as you close.'
  }
  return undefined
}

/** What to do once the last round is done, step by step. */
export function finishing(p: ToyPiece): string[] {
  if (!p.open)
    return [
      'Top up the stuffing until the piece is firm.',
      'Cut the yarn, leaving about 8 in (20 cm), and pull it through the last loop.',
      'With a yarn needle, go through the front loop of each of the last 6 stitches and pull tight to close the hole.',
      'Push the needle through the middle, bring it out at the side, and trim the end.',
    ]
  return [
    'Cut the yarn, leaving about 16 in (40 cm) for sewing, and pull it through the last loop.',
    howToStuff(p),
    'Set it aside. Sewing comes last, once every piece is made.',
  ]
}

export interface Eyes { /** Between this round of the body and the next. */ round: number; /** Stitches between them. */ apart: number }

/** Putting the toy together, in order: lowest pieces first, and on the same level the bigger first. */
export function assembly(toy: Toy, eyes: Eyes | null): { title: string; text: string; piece?: number }[] {
  const body = toy.pieces[0]
  const widest = Math.max(...body.counts)
  const sewn = toy.pieces.map((p, i) => ({ p, i })).filter(({ p }) => p.open)
    .sort((a, b) => (a.p.sewAt ?? 0) - (b.p.sewAt ?? 0) || b.p.counts.length - a.p.counts.length)
  return [
    { title: 'Find the front', text: `Every round starts at the middle of the back. On a round of ${widest}, count ${widest / 2} stitches from the marker: that's the middle of the front. Put a pin there.` },
    ...(eyes ? [{ title: 'Eyes', text: `Between rounds ${eyes.round} and ${eyes.round + 1}, about ${eyes.apart} stitches apart, the same distance each side of the pin. Safety eyes go on before you close the body. For a small child, embroider them instead.` }] : []),
    ...sewn.map(({ p, i }) => ({ title: p.make > 1 ? `${nameOf(p)} (${p.make})` : nameOf(p), text: `${p.sew ?? 'Sew it on.'} Pin ${p.make > 1 ? 'them' : 'it'} first and look from the front.`, piece: i })),
    { title: 'Face', text: "Embroider the rest of the face with the drawing beside you. It isn't part of the pattern." },
  ]
}
