// Animated, step-by-step pictures of how to make each stitch. They play on a
// loop like a GIF; you can pause and step through them one picture at a time.
//
// The drawings are simple diagrams (made here, so there are no licensing
// worries): the top loops of the round before, the hook, the loops on it, and
// an arrow for what to do next.

import { useEffect, useState } from 'react'

export type GuideKind = 'magic' | 'sc' | 'inc' | 'dec' | 'fasten'

const YARN = '#c76b86'
const YARN_DARK = '#8f3f58'
const OLD = '#b9aaa2'
const HOOK = '#5b6b7a'
const MOVE = '#2f8a57'

/** One picture of a guide. */
interface Frame {
  caption: string
  /** Hook tip position and angle (degrees; 0 = handle to the right). */
  hook?: { x: number; y: number; angle?: number; through?: number[] }
  /** Loops sitting on the hook. */
  loops?: number
  /** Yarn wrapped over the hook tip (a "yarn over"). */
  yo?: boolean
  /** Stitches of the round before to point out. */
  target?: number[]
  /** Only the front loop of these stitches is used (invisible decrease). */
  front?: boolean
  /** New stitches made so far: [stitch of the round before it sits on, how wide (1, or 2 for a dec)]. */
  made?: [number, number][]
  /** A green "do this" arrow, as an SVG path. */
  arrow?: string
  /** Magic ring pictures. */
  ring?: { r: number; sc: number; tail?: boolean; pull?: boolean }
}

/** The top loops of the round before: stitch i's middle. */
const sx = (i: number) => 40 + i * 45
const LOOP_Y = 108

const GUIDES: Record<GuideKind, { title: string; summary: string; frames: Frame[]; video?: { href: string; label: string } }> = {
  magic: {
    title: 'Magic ring',
    summary: 'An adjustable loop you crochet into, then pull shut, so the middle has no hole.',
    video: {
      href: 'https://commons.wikimedia.org/wiki/File:P%C3%B3%C5%82s%C5%82upki_w_magicznym_k%C3%B3%C5%82ku_-_instrukta%C5%BC_wideo.webm',
      label: 'Watch a real video of 6 sc in a magic ring (Wikimedia Commons, CC BY-SA)',
    },
    frames: [
      { caption: '1. Wrap the yarn twice around two fingers, the tail end in front, making a loop.', ring: { r: 34, sc: 0, tail: true } },
      { caption: '2. Put the hook into the middle of the loop, catch the working yarn, and pull it back through.', ring: { r: 34, sc: 0, tail: true }, hook: { x: 150, y: 92, angle: -30 }, loops: 0, yo: true, arrow: 'M150 92 C 152 70, 160 60, 176 54' },
      { caption: '3. Yarn over and pull through the loop on the hook (a chain 1 to hold it; it doesn\'t count as a stitch).', ring: { r: 34, sc: 0, tail: true }, hook: { x: 176, y: 50, angle: -20 }, loops: 1, yo: true },
      { caption: '4. Make a single crochet INTO the ring, working over both strands: 1 sc done.', ring: { r: 34, sc: 1, tail: true }, hook: { x: 176, y: 50, angle: -20 }, loops: 1 },
      { caption: '5. Keep going until you have 6 sc around the ring.', ring: { r: 34, sc: 6, tail: true }, hook: { x: 176, y: 50, angle: -20 }, loops: 1 },
      { caption: '6. Pull the tail firmly. The ring closes up tight: round 1 done (6 stitches).', ring: { r: 14, sc: 6, tail: true, pull: true } },
    ],
  },
  sc: {
    title: 'Single crochet (sc)',
    summary: 'The basic amigurumi stitch: one new stitch on top of one old one.',
    frames: [
      { caption: '1. Start with 1 loop on the hook. Find the next stitch: the "V" just past your last stitch.', hook: { x: 30, y: 58, angle: -25 }, loops: 1, target: [2] },
      { caption: '2. Push the hook in under BOTH loops of the top "V" of that stitch, front to back.', hook: { x: sx(2), y: LOOP_Y, angle: -25, through: [2] }, loops: 1, target: [2], arrow: `M${sx(2) - 30} 70 Q ${sx(2) - 20} 100, ${sx(2) - 4} ${LOOP_Y - 2}` },
      { caption: '3. Yarn over: wrap the working yarn over the hook from back to front.', hook: { x: sx(2), y: LOOP_Y, angle: -25, through: [2] }, loops: 1, yo: true, target: [2] },
      { caption: '4. Pull the hook back out through the stitch. Now there are 2 loops on the hook.', hook: { x: sx(2) - 6, y: 74, angle: -25 }, loops: 2, target: [2], arrow: `M${sx(2) - 2} ${LOOP_Y - 4} Q ${sx(2) - 2} 92, ${sx(2) - 6} 78` },
      { caption: '5. Yarn over again.', hook: { x: sx(2) - 6, y: 74, angle: -25 }, loops: 2, yo: true, target: [2] },
      { caption: '6. Pull through BOTH loops on the hook. 1 loop left: one single crochet done!', hook: { x: sx(2) + 10, y: 60, angle: -25 }, loops: 1, made: [[2, 1]] },
    ],
  },
  inc: {
    title: 'Increase (inc)',
    summary: '2 single crochet in the same stitch: the round gets one stitch bigger.',
    frames: [
      { caption: '1. Find the next stitch.', hook: { x: 30, y: 58, angle: -25 }, loops: 1, target: [2] },
      { caption: '2. Make 1 single crochet in it (hook in under both loops, yarn over, pull up a loop, yarn over, pull through both).', hook: { x: sx(2) + 8, y: 60, angle: -25 }, loops: 1, target: [2], made: [[2, 1]] },
      { caption: '3. Now put the hook into the SAME stitch again, under both loops.', hook: { x: sx(2), y: LOOP_Y, angle: -25, through: [2] }, loops: 1, target: [2], made: [[2, 1]], arrow: `M${sx(2) + 14} 66 Q ${sx(2) + 12} 96, ${sx(2) + 2} ${LOOP_Y - 3}` },
      { caption: '4. Make a second single crochet there: yarn over, pull up a loop (2 on hook), yarn over, pull through both.', hook: { x: sx(2) - 6, y: 74, angle: -25 }, loops: 2, yo: true, target: [2], made: [[2, 1]] },
      { caption: '5. Done: two new stitches sit on top of one. Count both!', hook: { x: sx(2) + 26, y: 58, angle: -25 }, loops: 1, made: [[1.75, 1], [2.25, 1]] },
    ],
  },
  dec: {
    title: 'Decrease (dec, the invisible way)',
    summary: 'Crochet 2 stitches together into 1: the round gets one stitch smaller. Using front loops only hides it.',
    frames: [
      { caption: '1. Find the next 2 stitches.', hook: { x: 30, y: 58, angle: -25 }, loops: 1, target: [2, 3], front: true },
      { caption: '2. Put the hook under the FRONT loop only of the first stitch (the loop nearest you).', hook: { x: sx(2), y: LOOP_Y + 4, angle: -25, through: [2] }, loops: 1, target: [2, 3], front: true, arrow: `M${sx(2) - 30} 72 Q ${sx(2) - 20} 100, ${sx(2) - 4} ${LOOP_Y + 2}` },
      { caption: '3. Without pulling out, also go under the FRONT loop only of the second stitch. 3 loops on the hook.', hook: { x: sx(3), y: LOOP_Y + 4, angle: -25, through: [2, 3] }, loops: 1, target: [2, 3], front: true, arrow: `M${sx(2) + 6} ${LOOP_Y + 6} Q ${sx(2) + 24} ${LOOP_Y + 14}, ${sx(3) - 4} ${LOOP_Y + 4}` },
      { caption: '4. Yarn over and pull through the 2 front loops. 2 loops on the hook.', hook: { x: sx(3) - 12, y: 76, angle: -25 }, loops: 2, yo: true, target: [2, 3], front: true },
      { caption: '5. Yarn over and pull through both loops. 1 loop left: two stitches became one.', hook: { x: sx(3) + 10, y: 60, angle: -25 }, loops: 1, made: [[2.5, 2]] },
    ],
  },
  fasten: {
    title: 'Close up and fasten off',
    summary: 'Finish the piece so it can\'t come undone.',
    frames: [
      { caption: '1. Cut the yarn, leaving a tail (a long one if this piece gets sewn on).', hook: { x: 120, y: 60, angle: -25 }, loops: 1 },
      { caption: '2. Yarn over and pull the tail all the way through the loop on the hook. Pull it snug.', hook: { x: 120, y: 60, angle: -25 }, loops: 1, yo: true, arrow: 'M126 54 Q 150 30, 180 34' },
      { caption: '3. Closed piece: thread the tail on a needle, go through the front loop of each of the last stitches, and pull it shut like a drawstring. Weave the tail inside.', ring: { r: 14, sc: 6, tail: true, pull: true } },
    ],
  },
}

/** Which guides a round needs, in order: magic ring first, then each stitch it uses. */
export function guidesFor(ops: string[], round: number, isLast: boolean): GuideKind[] {
  const out: GuideKind[] = []
  if (round === 0) out.push('magic')
  if (round === 0 || ops.includes('sc')) out.push('sc')
  if (ops.includes('inc')) out.push('inc')
  if (ops.includes('dec')) out.push('dec')
  if (isLast) out.push('fasten')
  return out
}

export function StitchGuide({ kind, compact = false }: { kind: GuideKind; compact?: boolean }) {
  const g = GUIDES[kind]
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(true)
  useEffect(() => setFrame(0), [kind])
  useEffect(() => {
    if (!playing) return
    // Linger longer on the last picture, like most crochet GIFs.
    const t = setTimeout(() => setFrame((f) => (f + 1) % g.frames.length), frame === g.frames.length - 1 ? 3200 : 2200)
    return () => clearTimeout(t)
  }, [playing, frame, g.frames.length])
  const f = g.frames[Math.min(frame, g.frames.length - 1)]
  return (
    <div className={`guide${compact ? ' compact' : ''}`}>
      <h3>{g.title}</h3>
      <p className="hint">{g.summary}</p>
      <svg viewBox="0 0 280 160" role="img" aria-label={f.caption}>
        <Scene f={f} />
      </svg>
      <p className="guide-caption">{f.caption}</p>
      <div className="guide-controls">
        <button className="small" onClick={() => { setPlaying(false); setFrame((frame - 1 + g.frames.length) % g.frames.length) }} aria-label="Previous picture">‹</button>
        <button className="small" onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        <button className="small" onClick={() => { setPlaying(false); setFrame((frame + 1) % g.frames.length) }} aria-label="Next picture">›</button>
        <span className="hint">{frame + 1} / {g.frames.length}</span>
      </div>
      {!compact && (
        <ol className="guide-steps">
          {g.frames.map((x, i) => (
            <li key={i} className={i === frame ? 'on' : ''} onClick={() => { setPlaying(false); setFrame(i) }}>{x.caption.replace(/^\d+\.\s*/, '')}</li>
          ))}
        </ol>
      )}
      {g.video && !compact && <p className="small"><a href={g.video.href} target="_blank" rel="noreferrer">{g.video.label}</a></p>}
    </div>
  )
}

function Scene({ f }: { f: Frame }) {
  const throughLoops = f.hook?.through ?? []
  return (
    <g>
      <defs>
        <marker id="arrowhead" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill={MOVE} />
        </marker>
      </defs>
      {f.ring ? <Ring {...f.ring} /> : <OldRound target={f.target ?? []} front={!!f.front} />}
      {(f.made ?? []).map(([at, w], i) => <NewStitch key={i} at={at} wide={w} />)}
      {f.hook && <Hook {...f.hook} loops={f.loops ?? 0} yo={!!f.yo} />}
      {/* The near half of a loop the hook goes through, drawn over the hook. */}
      {!f.ring && throughLoops.map((i) => (
        <path key={i} d={`M${sx(i) - 18} ${LOOP_Y} A 18 7 0 0 0 ${sx(i) + 18} ${LOOP_Y}`} fill="none" stroke={f.front ? YARN_DARK : OLD} strokeWidth={4} strokeLinecap="round" />
      ))}
      {f.arrow && <path d={f.arrow} fill="none" stroke={MOVE} strokeWidth={2.5} strokeDasharray="5 4" markerEnd="url(#arrowhead)" />}
    </g>
  )
}

/** The round before: a row of stitches, each with its "V" of two top loops. */
function OldRound({ target, front }: { target: number[]; front: boolean }) {
  return (
    <g>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const x = sx(i)
        const on = target.includes(i)
        return (
          <g key={i}>
            {on && <ellipse cx={x} cy={LOOP_Y + 18} rx={21} ry={30} fill="#fbe3ea" />}
            {/* the stitch's body */}
            <path d={`M${x - 10} 154 L${x - 4} ${LOOP_Y + 6} M${x + 10} 154 L${x + 4} ${LOOP_Y + 6}`} stroke={OLD} strokeWidth={5} strokeLinecap="round" />
            {/* the top "V": back loop, then front loop */}
            <path d={`M${x - 18} ${LOOP_Y} A 18 7 0 0 1 ${x + 18} ${LOOP_Y}`} fill="none" stroke={on && !front ? YARN_DARK : OLD} strokeWidth={4} strokeLinecap="round" />
            <path d={`M${x - 18} ${LOOP_Y} A 18 7 0 0 0 ${x + 18} ${LOOP_Y}`} fill="none" stroke={on ? YARN_DARK : OLD} strokeWidth={4} strokeLinecap="round" />
          </g>
        )
      })}
      {front && target.length > 0 && <text x={sx(target[target.length - 1]) + 22} y={LOOP_Y + 22} fontSize={10} fill={YARN_DARK}>front loops</text>}
    </g>
  )
}

/** A finished new stitch, sitting on top of stitch `at` of the round before. */
function NewStitch({ at, wide }: { at: number; wide: number }) {
  const x = sx(at)
  const half = wide === 2 ? 26 : 12
  return (
    <g>
      {/* a dec's legs lean in from both stitches it used (Λ); a sc's sit straight up (V) */}
      <path d={`M${x - half} ${LOOP_Y - 4} L${x - 3} 78 M${x + half} ${LOOP_Y - 4} L${x + 3} 78`} stroke={YARN} strokeWidth={5} strokeLinecap="round" />
      <path d={`M${x - 14} 76 A 14 6 0 0 1 ${x + 14} 76 A 14 6 0 0 1 ${x - 14} 76`} fill="none" stroke={YARN} strokeWidth={4} />
    </g>
  )
}

/** The hook, its tip at (x, y), with loops on its shaft and maybe yarn over its tip. */
function Hook({ x, y, angle = -25, loops, yo }: { x: number; y: number; angle?: number; loops: number; yo: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <path d="M2 0 L120 0" stroke={HOOK} strokeWidth={7} strokeLinecap="round" />
      <path d="M120 0 L170 0" stroke="#3e4a55" strokeWidth={11} strokeLinecap="round" />
      {/* the hook's throat */}
      <path d="M2 0 q -7 -1 -6 -7 q 1 -3 6 -2" fill="none" stroke={HOOK} strokeWidth={4} strokeLinecap="round" />
      {Array.from({ length: loops }, (_, i) => (
        <ellipse key={i} cx={26 + i * 13} cy={0} rx={4.5} ry={10} fill="none" stroke={YARN} strokeWidth={3.5} />
      ))}
      {yo && (
        <g>
          <path d="M9 -13 C 15 -13, 15 11, 9 11" fill="none" stroke={YARN} strokeWidth={3.5} />
          <path d="M9 11 C 30 26, 60 30, 110 40" fill="none" stroke={YARN} strokeWidth={3} />
          <text x={2} y={-18} fontSize={10} fill={MOVE} transform="rotate(25 2 -18)">yarn over</text>
        </g>
      )}
    </g>
  )
}

/** A magic ring with `sc` stitches worked into it. */
function Ring({ r, sc, tail, pull }: { r: number; sc: number; tail?: boolean; pull?: boolean }) {
  const cx = 130, cy = 92
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={YARN} strokeWidth={4} />
      <circle cx={cx} cy={cy} r={r + 3} fill="none" stroke={YARN} strokeWidth={2} opacity={0.6} />
      {tail && <path d={`M${cx - r * 0.7} ${cy + r * 0.7} Q ${cx - r - 20} ${cy + r + 20}, ${cx - r - 50} ${cy + r + 40}`} fill="none" stroke={YARN} strokeWidth={4} strokeLinecap="round" />}
      {tail && <text x={cx - r - 64} y={cy + r + 56 > 158 ? 156 : cy + r + 56} fontSize={10} fill={YARN_DARK}>tail</text>}
      {pull && <path d={`M${cx - r - 30} ${cy + r + 18} L ${cx - r - 58} ${cy + r + 40}`} stroke={MOVE} strokeWidth={2.5} strokeDasharray="5 4" markerEnd="url(#arrowhead)" />}
      {Array.from({ length: sc }, (_, i) => {
        const a = -Math.PI / 2 + (i / 6) * Math.PI * 2
        const ix = cx + Math.cos(a) * r, iy = cy + Math.sin(a) * r
        const ox = cx + Math.cos(a) * (r + 22), oy = cy + Math.sin(a) * (r + 22)
        const px = -Math.sin(a) * 8, py = Math.cos(a) * 8
        return (
          <g key={i}>
            <path d={`M${ix - px * 0.4} ${iy - py * 0.4} L${ox - px} ${oy - py} M${ix + px * 0.4} ${iy + py * 0.4} L${ox + px} ${oy + py}`} stroke={YARN_DARK} strokeWidth={3.5} strokeLinecap="round" />
            <text x={ox + Math.cos(a) * 10 - 3} y={oy + Math.sin(a) * 10 + 4} fontSize={10} fill={YARN_DARK}>{i + 1}</text>
          </g>
        )
      })}
      {sc === 0 && <text x={cx + r + 10} y={cy + 4} fontSize={10} fill={YARN_DARK}>loop</text>}
    </g>
  )
}
