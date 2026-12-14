// The how-to figures: yarn and hook drawn from 3D centre lines.
//
// Every strand is a list of points [x, y, z] on a 480 x 360 page, where z comes
// towards you. Strands are cut into short lengths and painted from back to
// front, so what passes over what always follows from the depths and is never
// typed in. If a figure looks wrong, its path is wrong: fix the points.

export type P3 = [number, number, number]
type Look = 'yarn' | 'old' | 'tail' | 'hook'
interface Strand { look: Look; pts: P3[]; r?: number; closed?: boolean }
export interface Figure {
  caption: string
  strands: Strand[]
  /** Hook from its handle end to its tip. */
  hook?: [P3, P3]
  /** Draw the hook's tip over the fabric, so you can see where it comes out. */
  tipOver?: boolean
  /** Movement arrows, drawn on top. */
  arrows?: [number, number][][]
  labels?: { text: string; x: number; y: number; end?: boolean }[]
  /** A small ring that points something out. */
  marks?: { x: number; y: number; r: number }[]
}
export interface Technique { id: string; name: string; short: string; figures: Figure[] }

export const WIDE = 480
export const HIGH = 360
export const YARN = 9
const HOOK = 8.5

/** A smooth curve through the points. */
function smooth(p: P3[], closed = false, per = 10): P3[] {
  const n = p.length
  const at = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))])
  const out: P3[] = []
  for (let i = 0; i < (closed ? n : n - 1); i++)
    for (let k = 0; k < per; k++) {
      const t = k / per
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      out.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)) as P3)
    }
  out.push(closed ? out[0] : p[n - 1])
  return out
}

export interface Paint { look: Look; d: string; w: number; z: number; round?: boolean; /** The hook's head, drawn as its own shape here, turned this way. */ head?: { x: number; y: number; turn: number; flip: boolean } }

/** Length of the hook's head: the shaft stops here and the head takes over. */
const HEAD = 46

const path = (p: P3[]) => 'M' + p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')

/** Everything in a figure as short strokes, back to front. */
export function paintOrder(f: Figure): Paint[] {
  const out: Paint[] = []
  const all: Strand[] = [...f.strands]
  if (f.hook) {
    const [a, b] = f.hook
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const neck = a.map((v, j) => v + (b[j] - v) * (1 - HEAD / l)) as P3
    all.push({ look: 'hook', pts: [a, neck], r: HOOK })
    // The opening of the hook faces down the page.
    out.push({ look: 'hook', d: '', w: 0, z: f.tipOver ? 60 : (b[2] + neck[2]) / 2, head: { x: b[0], y: b[1], turn: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, flip: b[0] < a[0] } })
  }
  for (const s of all) {
    const line = smooth(s.pts, s.closed, s.look === 'hook' ? 60 : 10)
    const step = 3
    for (let i = 0; i < line.length - 1; i += step) {
      const last = Math.min(line.length - 1, i + step)
      // A little overlap with the next length hides the joins.
      const from = Math.max(0, i - 1), to = Math.min(line.length - 1, last + 1)
      const z = line.slice(i, last + 1).reduce((a, q) => a + q[2], 0) / (last - i + 1)
      out.push({ look: s.look, d: path(line.slice(from, to + 1)), w: 2 * (s.r ?? YARN), z })
    }
    // Rounded ends, tucked just behind the strand itself.
    if (!s.closed) for (const q of s.look === 'hook' ? [line[0]] : [line[0], line[line.length - 1]]) out.push({ look: s.look, d: `M${q[0]} ${q[1]}h0.01`, w: 2 * (s.r ?? YARN), z: q[2] - 3, round: true })
  }
  return out.sort((a, b) => a.z - b.z)
}

// ---------------------------------------------------------------------------
// Pieces the scenes are built from.

/** A loop sitting on the hook: up behind it, over the top, down in front. */
const onHook = (x: number, y: number, from: P3, to: P3): P3[] => [
  from, [x + 9, y + 42, -16], [x + 8, y + 4, -22], [x + 2, y - 17, -6], [x - 6, y - 14, 14], [x - 8, y + 6, 22], [x - 7, y + 40, 20], to,
]

/** A loop round a slanted hook at `t` (0 = handle, 1 = tip), standing on `base`. */
function slant([a, b]: [P3, P3], t: number, base: P3): Strand {
  const h = [0, 1, 2].map((j) => a[j] + t * (b[j] - a[j]))
  const l = Math.hypot(b[0] - a[0], b[1] - a[1])
  const d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]
  // Across the hook, pointing up the page.
  const n = d[0] < 0 ? [-d[1], d[0]] : [d[1], -d[0]]
  const at = (along: number, up: number, z: number): P3 => [h[0] + d[0] * along + n[0] * up, h[1] + d[1] * along + n[1] * up, h[2] + z]
  return { look: 'yarn', pts: [[base[0] + 8, base[1], base[2] - 6], at(13, -16, -18), at(9, 4, -24), at(3, 19, -6), at(-6, 18, 14), at(-12, 2, 24), at(-11, -20, 22), base] }
}

/** The top of a finished stitch seen from above: a flat V, like one link of a braid. */
function top(x: number, y: number, look: Look, angle = 0, w = 30): Strand[] {
  const c = Math.cos(angle), s = Math.sin(angle)
  const at = (u: number, v: number, z: number): P3 => [x + u * c - v * s, y + u * s + v * c, z]
  return [
    { look, r: 6.5, pts: [at(-w, 1, -8), at(-w * 0.3, -10, -10), at(w * 0.5, -8, -10), at(w * 0.95, 0, -8)] },
    { look, r: 6.5, pts: [at(-w, 1, 10), at(-w * 0.3, 11, 16), at(w * 0.5, 9, 16), at(w * 0.95, 0, 10)] },
  ]
}
/** The body of a finished stitch: two legs meeting at the bottom. */
function legs(x: number, y: number, look: Look, h = 46, w = 18): Strand[] {
  return [
    { look, r: 6.5, pts: [[x - w, y, 2], [x - w * 0.8, y + h * 0.5, 4], [x - 1, y + h, 2]] },
    { look, r: 6.5, pts: [[x + w, y, 2], [x + w * 0.8, y + h * 0.5, 4], [x + 1, y + h, 2]] },
  ]
}

/** A strip of the round before: its tops, with their legs below. */
function row(y: number, look: Look = 'old', skip: number[] = []): Strand[] {
  return [60, 120, 180, 240, 300, 360, 420].flatMap((x, i) => [...legs(x, y + 16, look), ...(skip.includes(i) ? [] : top(x, y, look))])
}
/** A finished stitch of this round standing on the round before. */
const done = (x: number, y: number, look: Look = 'yarn'): Strand[] => [...legs(x, y - 48, look, 48), ...top(x, y - 62, look)]

// ---------------------------------------------------------------------------
// Magic ring.

/** The tail comes up from the lower left and goes round clockwise, back to where it started. */
const RING: P3[] = [[112, 338, 0], [134, 280, 0], [150, 222, -8], [172, 172, -10], [214, 136, 0], [266, 126, 0], [322, 150, 0], [350, 206, 0], [334, 268, 0], [276, 302, 0], [214, 284, 0], [182, 234, 4], [173, 190, 12]]
const TAIL = { text: 'tail', x: 96, y: 342, end: true }

/** The ring once it's locked: round, with the tail lying along it. */
const LOCKED: Strand[] = [
  { look: 'yarn', closed: true, pts: [[240, 178, 0], [300, 196, 0], [326, 250, 0], [300, 304, 0], [240, 324, 0], [180, 304, 0], [154, 250, 0], [180, 196, 0]] },
  { look: 'tail', pts: [[262, 180, -14], [226, 192, -8], [190, 214, -4], [172, 252, -2], [150, 300, 2], [122, 344, 2]] },
]
const KNOT: Strand = { look: 'yarn', pts: [[262, 172, -10], [276, 152, 6], [290, 160, 12], [284, 180, 10], [266, 184, 8], [258, 168, 4]] }
const Y = 84
const FLAT_HOOK: [P3, P3] = [[474, Y + 8, 0], [96, Y, 0]]
const INTO_RING: [P3, P3] = [[468, 66, 44], [116, 226, -36]]
const FIRST = onHook(286, Y, [272, 168, -8], [280, 158, 12])
/** Two strands come up out of the ring, over its edge, to the hook. */
const PULLED: P3[] = [[40, 150, -26], [130, 158, -26], [206, 172, -24], [216, 206, -14], [222, 222, 8], [226, 196, 22], [232, 150, 8], [236, Y + 4, -22], [230, Y - 17, -6], [222, Y - 14, 14], [220, Y + 6, 22], [214, 150, 24], [206, 200, 24], [200, 226, 8]]

/** Finished stitches round the ring, counted from the first (at the top right), going left. */
function around(n: number, cx = 240, cy = 250, r = 76, spread = 0.62, start = -1.2, big = 1): Strand[] {
  return Array.from({ length: n }, (_, i) => {
    const a = start - i * spread
    const [c, s] = [Math.cos(a), Math.sin(a)]
    const at = (u: number, v: number, z: number): P3 => [cx + u * c - v * s, cy + u * s + v * c, z]
    return [
      { look: 'yarn' as const, r: 6.5, pts: [at(r - 16, -4 * big, 6), at(r + 8 * big, -13 * big, 22), at(r + 34 * big, -15 * big, 18)] as P3[] },
      { look: 'yarn' as const, r: 6.5, pts: [at(r - 16, 4 * big, 6), at(r + 8 * big, 13 * big, 22), at(r + 34 * big, 15 * big, 18)] as P3[] },
      ...top(...(at(r + 42 * big, 0, 0).slice(0, 2) as [number, number]), 'yarn', a - Math.PI / 2, 25 * big).map((t) => ({ ...t, pts: t.pts.map((q) => [q[0], q[1], q[2] + 20] as P3) })),
    ]
  }).flat()
}

const magicRing: Figure[] = [
  {
    caption: 'Leave a 6 in (15 cm) tail. Make a loop, with the working yarn crossing over the tail.',
    strands: [{ look: 'yarn', pts: [...RING, [170, 136, 12], [160, 92, 6], [124, 56, 0], [72, 40, 0]] }],
    labels: [TAIL, { text: 'working yarn', x: 88, y: 24 }], marks: [{ x: 171, y: 178, r: 26 }],
  },
  {
    caption: 'Pinch the crossing. Put the hook into the loop, front to back.',
    strands: [{ look: 'yarn', pts: [...RING, [172, 140, 10], [184, 98, -24], [192, 66, -50], [166, 38, -40], [110, 26, -10], [60, 26, 0]] }],
    hook: [[452, 336, 48], [190, 52, -36]], labels: [TAIL], arrows: [[[404, 238], [336, 164]]],
  },
  {
    caption: 'Catch the working yarn and pull it through the loop.',
    strands: [{ look: 'yarn', pts: [...RING, [178, 148, 8], [198, 120, -18], [222, 126, -30], [240, 154, -24], [258, 174, 0], [276, 160, 26], [282, 120, 34], [274, 72, 28], [262, 48, 10], [246, 46, -14], [226, 66, -26], [184, 78, -18], [130, 74, -8], [60, 62, 0]] }],
    hook: [[474, 72, 4], [150, 64, 4]], labels: [TAIL], arrows: [[[318, 168], [322, 104]]],
  },
  {
    caption: 'Yarn over: bring the working yarn over the hook.',
    strands: [{ look: 'yarn', pts: [...RING, [178, 148, 8], [198, 120, -18], [222, 126, -30], [240, 154, -24], [258, 174, 0], [276, 160, 26], [284, 120, 34], [280, 72, 28], [270, 48, 10], [254, 46, -14], [238, 80, -26], [206, 96, -28], [184, 70, -22], [176, 46, -6], [164, 50, 16], [152, 78, 24], [112, 112, 14], [56, 124, 0]] }],
    hook: [[474, 72, 4], [134, 64, 4]], labels: [TAIL], arrows: [[[110, 84], [118, 34], [162, 22]]],
  },
  {
    caption: "Pull it through the loop on the hook. This chain locks the ring. Don't count it as a stitch.",
    strands: [...LOCKED, KNOT, { look: 'yarn', pts: FIRST }, { look: 'yarn', pts: [[260, 172, -20], [200, 150, -22], [130, 140, -12], [44, 146, 0]] }],
    hook: FLAT_HOOK, labels: [TAIL],
  },
  {
    caption: 'Put the hook into the ring, so it goes under both the ring and the tail.',
    strands: [...LOCKED, KNOT, slant(INTO_RING, 0.36, [282, 160, 12]), { look: 'yarn', pts: [[260, 172, -20], [200, 146, -40], [130, 130, -30], [44, 126, 0]] }],
    hook: INTO_RING, labels: [TAIL], arrows: [[[432, 148], [366, 174]]],
  },
  {
    caption: 'Yarn over and pull up a loop. Now there are 2 loops on the hook.',
    strands: [...LOCKED, KNOT, { look: 'yarn', pts: FIRST }, { look: 'yarn', pts: PULLED }],
    hook: FLAT_HOOK, labels: [TAIL, { text: '1', x: 284, y: 50 }, { text: '2', x: 228, y: 50 }],
  },
  {
    caption: 'Yarn over and pull through both loops. That is 1 single crochet (sc).',
    strands: [...LOCKED, ...around(1), { look: 'yarn', pts: onHook(236, Y, [262, 132, 8], [250, 132, 26]) }, { look: 'yarn', pts: [[246, 136, -20], [180, 142, -24], [110, 138, -10], [44, 140, 0]] }],
    hook: FLAT_HOOK, labels: [TAIL],
  },
  {
    caption: 'Repeat the last 3 steps until you have 6 sc, working over the tail.',
    strands: [...LOCKED.map((x) => ({ ...x, pts: x.pts.map((q) => [q[0] + 30, q[1] - 40, q[2]] as P3) })), ...around(6, 270, 210, 74, 0.6, -0.75)], labels: [{ ...TAIL, x: 128, y: 306 }],
  },
  {
    caption: 'Pull the tail to close the hole. Put a marker in the first sc: round 2 starts there.',
    strands: [...around(6, 270, 160, 30, Math.PI / 3, -Math.PI / 2, 1.55), { look: 'tail', pts: [[266, 162, 2], [232, 220, -8], [186, 284, -4], [146, 338, 2]] }],
    labels: [{ ...TAIL, x: 130 }, { text: 'first sc', x: 330, y: 40 }], marks: [{ x: 270, y: 66, r: 44 }], arrows: [[[214, 300], [182, 344]]],
  },
]

// ---------------------------------------------------------------------------
// Single crochet, increase, decrease: worked into the round before.

const R = 250
const LOOP = (x: number, base: P3): Strand => ({ look: 'yarn', pts: onHook(x, Y, [base[0] + 6, base[1], -8], base) })
/** Two strands that come out under the front of the stitch at x and go up, in front of it, to the hook. */
const through = (x: number, hx = x, tail = true): Strand => ({
  look: 'yarn',
  pts: [...(tail ? [[40, 186, -30], [x - 80, 196, -30], [x - 30, R - 26, -30]] as P3[] : []), [x + 2, R + 4, -26], [x + 5, R + 27, -4], [x + 8, R + 8, 28], [hx + 9, Y + 60, 8], [hx + 8, Y + 4, -22], [hx + 2, Y - 17, -6], [hx - 6, Y - 14, 14], [hx - 9, Y + 6, 22], [hx - 11, Y + 60, 30], [x - 10, R + 8, 30], [x - 8, R + 28, -2], [x - 4, R + 8, -24]],
})
const yarnBehind = (y = 150): Strand => ({ look: 'yarn', pts: [[40, y, 0], [110, y - 8, -20], [200, y + 10, -26], [276, 176, -12]] })
const yarnOver = (x: number): Strand => ({ look: 'yarn', pts: [[276, 176, -24], [214, 150, -28], [x + 20, 126, -26], [x + 8, Y, -22], [x, Y - 18, -4], [x - 10, Y - 12, 16], [x - 16, Y + 14, 24], [x - 46, 134, 14], [36, 156, 0]] })

const INTO: [P3, P3] = [[452, 62, 46], [198, R + 18, -34]]
const FRONT_1: [P3, P3] = [[462, R - 104, 46], [194, R + 14, -8]]
const FRONT_2: [P3, P3] = [[466, R - 62, 46], [134, R + 8, -8]]

const single: Figure[] = [
  {
    caption: 'Put the hook under both loops of the next stitch.',
    strands: [...row(R), ...done(300, R), slant(INTO, 0.46, [304, 180, 14]), yarnBehind()],
    hook: INTO, tipOver: true, arrows: [[[446, 122], [392, 162]]],
  },
  { caption: 'Yarn over.', strands: [...row(R), ...done(300, R), LOOP(300, [296, 176, 14]), yarnOver(150)], hook: FLAT_HOOK, arrows: [[[92, 112], [100, 52], [148, 40]]] },
  { caption: 'Pull up a loop. Now there are 2 loops on the hook.', strands: [...row(R), ...done(300, R), LOOP(300, [296, 176, 14]), through(240)], hook: FLAT_HOOK, labels: [{ text: '1', x: 298, y: 50 }, { text: '2', x: 238, y: 50 }] },
  { caption: 'Yarn over again.', strands: [...row(R), ...done(300, R), LOOP(300, [296, 176, 14]), through(240, 240, false), yarnOver(150)], hook: FLAT_HOOK, arrows: [[[92, 112], [100, 52], [148, 40]]] },
  { caption: 'Pull through both loops. That is 1 sc.', strands: [...row(R), ...done(300, R), ...done(240, R), LOOP(240, [236, 176, 14]), { look: 'yarn', pts: [[40, 160, 0], [120, 156, -20], [216, 176, -14]] }], hook: FLAT_HOOK },
]

const INTO_SAME: [P3, P3] = [[420, 50, 46], [186, R + 20, -34]]

const increase: Figure[] = [
  { caption: 'Work 1 sc into the next stitch.', strands: [...row(R), ...done(300, R), ...done(240, R), LOOP(240, [236, 176, 14]), { look: 'yarn', pts: [[40, 160, 0], [120, 156, -20], [216, 176, -14]] }], hook: FLAT_HOOK },
  { caption: 'Put the hook into the same stitch again.', strands: [...row(R), ...done(300, R), ...done(252, R), slant(INTO_SAME, 0.56, [258, 178, 14]), { look: 'yarn', pts: [[40, 150, 0], [120, 146, -24], [226, 176, -14]] }], hook: INTO_SAME, tipOver: true, marks: [{ x: 238, y: R, r: 34 }] },
  { caption: 'Work another sc. 2 stitches now stand in 1.', strands: [...row(R), ...done(336, R), ...spread(240)], marks: [{ x: 240, y: R + 6, r: 34 }] },
]
/** Two stitches fanning out of one. */
function spread(x: number): Strand[] {
  const one = (d: number): Strand[] => [
    { look: 'yarn', r: 6.5, pts: [[x + d * 34 - 16, R - 50, 4], [x + d * 24 - 10, R - 24, 8], [x + d * 5, R + 4, 12]] },
    { look: 'yarn', r: 6.5, pts: [[x + d * 34 + 16, R - 50, 4], [x + d * 24 + 10, R - 24, 8], [x + d * 5 + 2, R + 4, 12]] },
    ...top(x + d * 34, R - 62, 'yarn'),
  ]
  return [...one(1), ...one(-1)]
}

const decrease: Figure[] = [
  { caption: 'Put the hook under the front loop only of the next stitch.', strands: [...row(R), ...done(300, R), slant(FRONT_1, 0.42, [318, 182, 18])], hook: FRONT_1, tipOver: true, marks: [{ x: 240, y: R + 4, r: 34 }] },
  { caption: 'Then under the front loop only of the stitch after it.', strands: [...row(R), ...done(300, R), slant(FRONT_2, 0.38, [322, 186, 18])], hook: FRONT_2, tipOver: true, marks: [{ x: 180, y: R + 4, r: 32 }, { x: 240, y: R + 4, r: 32 }] },
  { caption: 'Yarn over and pull through both front loops. 2 loops on the hook.', strands: [...row(R), ...done(300, R), LOOP(300, [296, 176, 14]), through(210, 236)], hook: FLAT_HOOK, labels: [{ text: '1', x: 298, y: 50 }, { text: '2', x: 234, y: 50 }] },
  { caption: 'Yarn over and pull through both loops. 2 stitches are now 1.', strands: [...row(R), ...done(300, R), ...narrow(210), LOOP(212, [208, 176, 14]), { look: 'yarn', pts: [[40, 160, 0], [110, 156, -20], [190, 176, -14]] }], hook: FLAT_HOOK },
]
/** One stitch standing on two. */
function narrow(x: number): Strand[] {
  return [
    { look: 'yarn', r: 6.5, pts: [[x - 16, R - 50, 4], [x - 22, R - 24, 8], [x - 30, R + 10, 12]] },
    { look: 'yarn', r: 6.5, pts: [[x + 16, R - 50, 4], [x + 22, R - 24, 8], [x + 30, R + 10, 12]] },
    ...top(x, R - 62, 'yarn'),
  ]
}

export const TECHNIQUES: Technique[] = [
  { id: 'ring', name: 'Magic ring', short: 'magic ring', figures: magicRing },
  { id: 'inc', name: 'Increase (inc)', short: 'inc', figures: increase },
  { id: 'dec', name: 'Invisible decrease (dec)', short: 'dec', figures: decrease },
  { id: 'sc', name: 'Single crochet (sc)', short: 'sc', figures: single },
]
