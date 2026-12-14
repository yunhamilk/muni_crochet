// "Make it": every piece, every round and following along, as one thing. It
// sits on the design page, and fills the screen at /follow/CODE. Both share
// the same saved place, so you can go in and out without losing it.

import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { SHOP_OPEN, useSetting, WHEN } from './app'
import { yarnName } from './colors'
import type { Choices } from './designs'
import { eyesOf } from './face'
import { TECHNIQUES } from './figures'
import { HowTo, useKnown } from './HowTo'
import { assembly, finishing, tell, type Eyes } from './instructions'
import { Link, PieceView } from './parts'
import { nameOf, pieceTotal, type Toy, type ToyPiece } from './toy'

const SEW = -1
const SIZES = ['Standard', 'Large', 'Extra large']

export interface MakeItProps {
  toy: Toy
  /** The design's code or example id. */
  id: string
  choices: Choices
  colors: string[]
  picture: string
  panel: string
  /** Everything is open (bought and checked). */
  ready: boolean
  isExample: boolean
  /** Filling the screen, for making. */
  full?: boolean
  /** Shown inside the owner's studio: no ways out to other pages. */
  studio?: boolean
}

export function MakeIt({ toy, id, choices, colors, picture, panel, ready, isExample, full = false, studio = false }: MakeItProps) {
  // A saved place belongs to one pattern: another size or gauge is another pattern.
  const pattern = `${id}-${choices.inches}-${toy.gauge.stitchWidth.toFixed(3)}-${toy.gauge.rowHeight.toFixed(3)}`
  return <Maker key={pattern} {...{ toy, id, choices, colors, picture, panel, ready, isExample, full, studio, pattern }} />
}

interface Place { /** The round each copy has got to: 0 = not started, one past the last = made. */ at: Record<string, number>; piece: number | null; copy: number }

function Maker({ toy, id, choices, colors, picture, panel, ready, isExample, full, studio, pattern }: MakeItProps & { pattern: string }) {
  const [saved, save] = useSetting<Place>(`muni-make-${pattern}`, { at: {}, piece: null, copy: 1 })
  const first = ready ? 0 : Math.max(0, toy.free.whole)
  const piece = saved.piece === null || saved.piece >= toy.pieces.length ? first : saved.piece
  const p = piece === SEW ? null : toy.pieces[piece]
  const copy = p ? Math.min(saved.copy, p.make) : 1
  const key = (q: ToyPiece, c: number) => `${q.name}|${c}`
  const reached = (q: ToyPiece, c: number) => saved.at[key(q, c)] ?? 0
  const made = (q: ToyPiece) => Array.from({ length: q.make }, (_, c) => reached(q, c + 1) > q.counts.length).filter(Boolean).length
  const open = (i: number) => (ready ? toy.pieces[i].counts.length : toy.free.rounds[i])
  const [picking, setPicking] = useState(false)
  const pick = (i: number, c = 1) => { save({ ...saved, piece: i, copy: c }); setPicking(false) }
  const move = (to: number) => p && save({ at: { ...saved.at, [key(p, copy)]: to }, piece, copy })

  const all = pieceTotal(toy)
  const done = toy.pieces.reduce((n, q) => n + made(q), 0)
  const started = Object.values(saved.at).some((n) => n > 0)
  const elsewhere = useMemo(() => !started && startedElsewhere(id, pattern), [started, id, pattern])
  const [size, setSize] = useSetting('muni-text', 0)
  const [left, setLeft] = useSetting('muni-left', false)

  /** The next thing to make after this piece is finished. */
  const following = () => {
    if (!p) return null
    if (copy < p.make) return { label: `Start ${nameOf(p).toLowerCase()} ${copy + 1} of ${p.make}`, go: () => pick(piece, copy + 1) }
    const i = toy.pieces.findIndex((q, k) => k !== piece && made(q) < q.make)
    return i < 0 ? { label: 'Sew it up', go: () => pick(SEW) } : { label: `Next piece: ${nameOf(toy.pieces[i])}`, go: () => pick(i, made(toy.pieces[i]) + 1) }
  }

  const cell = (q: ToyPiece, i: number) => {
    const at = Math.max(...Array.from({ length: q.make }, (_, c) => (reached(q, c + 1) > q.counts.length ? 0 : reached(q, c + 1))))
    const n = made(q), rounds = q.counts.length
    const say = n === q.make ? 'Made' : at > 0 && at <= open(i) ? `Rnd ${at} of ${rounds}` : n > 0 ? `${n} of ${q.make} made` : open(i) >= rounds ? (ready ? `${rounds} rounds` : `All ${rounds} free`) : `${open(i)} of ${rounds} free`
    return (
      <button key={q.name} className="cell" aria-pressed={piece === i} aria-label={`${nameOf(q)}${q.make > 1 ? `, make ${q.make}` : ''}, ${say}`} onClick={() => pick(i, Math.min(q.make, n + 1))}>
        <Outline piece={q} color={colors[i]} upTo={n === q.make ? rounds : at} />
        <span>{nameOf(q)}{q.make > 1 && ` ×${q.make}`}<small>{n === q.make && '✓ '}{say}</small></span>
      </button>
    )
  }
  return (
    <section id="make" className={`make white text-${size}${full ? ' make-full' : ''}`}>
      <div className="wrap">
        <div className="make-head">
          <h2>Make it</h2>
          <Needs toy={toy} choices={choices} yarn={p ? yarnName(colors[piece]) : null} color={p ? colors[piece] : colors[0]} {...{ size, setSize, left, setLeft }} />
          {studio ? null : full
            ? <Link to={`/${isExample ? 'example' : 'design'}/${id}#make`} className="button second">Done for now</Link>
            : <Link to={`/follow/${id}`} className="button second">Full screen</Link>}
        </div>

        <button className="cell picker-bar" aria-expanded={picking} onClick={() => setPicking(!picking)}>
          {p ? <Outline piece={p} color={colors[piece]} upTo={reached(p, copy)} /> : <Needle color={colors[0]} />}
          <span>{p ? `${nameOf(p)}${p.make > 1 ? ` ×${p.make}` : ''}` : 'Sew it up'}<small>{p ? `Piece ${piece + 1} of ${toy.pieces.length}` : 'Last step'}</small></span>
          <u>{picking ? 'Close' : 'All pieces'}</u>
        </button>
        <div className={`picker${picking ? ' picking' : ''}${toy.pieces.length < 6 ? ' few' : ''}`} role="group" aria-label="Pieces">
          {toy.pieces.map(cell)}
          <button className="cell" aria-pressed={piece === SEW} onClick={() => pick(SEW)}><Needle color={colors[0]} /><span>Sew it up<small>{done === all ? 'Ready for this' : started ? `${done} of ${all} made` : 'Last step'}</small></span></button>
        </div>

        {p ? (
          <Work key={`${p.name}|${copy}`} {...{ toy, id, p, piece, copy, color: colors[piece], panel, left, full: !!full, ready, isExample }} free={open(piece)} at={reached(p, copy)} move={move}
            onCopy={(c) => pick(piece, c)} copies={Array.from({ length: p.make }, (_, c) => reached(p, c + 1) > p.counts.length)} next={following()}
            elsewhere={elsewhere}
            another={() => { const i = toy.pieces.findIndex((q, k) => k !== piece && reached(q, 1) === 0); pick(i < 0 ? first : i) }} />
        ) : <SewItUp {...{ toy, id, picture, ready, isExample }} />}
      </div>
    </section>
  )
}

/** Is this design under way in another size or gauge? */
function startedElsewhere(id: string, pattern: string): boolean {
  return Object.keys(localStorage).some((k) => {
    if (!k.startsWith(`muni-make-${id}-`) || k === `muni-make-${pattern}`) return false
    try { return Object.values((JSON.parse(localStorage.getItem(k)!) as Place).at).some((n) => n > 1) } catch { return false }
  })
}

/** Yarn, hook and gauge, always in view; what else you need and the settings behind it. */
function Needs({ toy, choices, yarn, color, size, setSize, left, setLeft }: { toy: Toy; choices: Choices; yarn: string | null; color: string; size: number; setSize: (n: number) => void; left: boolean; setLeft: (v: boolean) => void }) {
  const own = choices.own
  const [awake, setAwake] = useState<WakeLockSentinel | null>(null)
  useEffect(() => () => { awake?.release() }, [awake])
  const box = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    // A tap anywhere else, or Escape, closes it.
    const away = (e: Event) => { if (box.current?.open && !e.composedPath().includes(box.current)) box.current.open = false }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && box.current) box.current.open = false }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [])
  return (
    <>
      <p className="materials">
        {yarn && <span><i className="dot" style={{ background: color }} /><b>{yarn}</b>{!own && ', worsted'}</span>}
        <span>{own ? 'your swatch hook' : '3.5 mm hook'}</span>
        <span>{own ? `${own.st} sc × ${own.rows} rounds` : '20 sc × 22 rounds'}</span>
      </p>
      <details className="needs-box" ref={box}>
        <summary>What you need</summary>
      <div className="needs">
        <div>
          <p>Gauge is counted over 4 in (10 cm) of single crochet. {own ? 'This is the one you entered, so use the yarn and hook you made your swatch with.' : 'Start with a 3.5 mm (US E-4) hook. If you get fewer stitches, try a smaller one; if you get more, a bigger one.'} Change it above, and the rounds are counted again.</p>
          <p>Also: a stitch marker, a yarn needle, pins, scissors and stuffing. {pieceTotal(toy)} pieces in all.</p>
          <p>You work in a spiral with the right side facing you: no joining and no turning. US terms.</p>
        </div>
        <div>
          <fieldset><legend>Text size</legend>
            <div className="choices">{SIZES.map((s, i) => <label key={s}><input type="radio" name="size" checked={size === i} onChange={() => setSize(i)} /><span>{s}</span></label>)}</div>
          </fieldset>
          <label className="agree"><input type="checkbox" checked={left} onChange={(e) => setLeft(e.target.checked)} /><span>I crochet left-handed</span></label>
          {'wakeLock' in navigator && (
            <label className="agree"><input type="checkbox" checked={!!awake} onChange={async (e) => {
              if (!e.target.checked) { awake?.release(); return setAwake(null) }
              try { setAwake(await navigator.wakeLock.request('screen')) } catch { setAwake(null) }
            }} /><span>Keep the screen on</span></label>
          )}
        </div>
      </div>
      </details>
    </>
  )
}

/** One copy of one piece. The words, the list and the 3D piece all follow one number: the round you're on. */
function Work({ toy, id, p, piece, copy, copies, color, panel, left, full, ready, isExample, elsewhere, free, at, move, onCopy, next, another }: {
  toy: Toy; id: string; p: ToyPiece; piece: number; copy: number; copies: boolean[]; color: string; panel: string; left: boolean; full: boolean; ready: boolean; isExample: boolean
  /** Under way in another size. */ elsewhere: boolean
  free: number; at: number; move: (to: number) => void; onCopy: (c: number) => void; next: { label: string; go: () => void } | null; another: () => void
}) {
  const last = p.counts.length
  const round = Math.min(free, Math.max(1, at))
  const finished = at > last
  const stopped = !finished && at > free
  const working = !finished && !stopped
  const told = tell(p, round)
  const { knows, learn } = useKnown()
  const [tab, setTab] = useState<string | null>(null)
  const [ticks, setTicks] = useState(0)

  const go = (to: number) => { move(to); setTicks(0); setTab(null) }
  // While making, a technique you haven't met opens by itself. On the design page, only when asked.
  const fresh = full && working && told.needs[0] !== 'sc' && !knows(told.needs[0]) ? told.needs[0] : null
  const shown = tab ?? fresh ?? 'piece'
  const before = round > 1 ? p.counts[round - 2] : 0, now = p.counts[round - 1]
  const name = nameOf(p).toLowerCase()
  const short = name.replace(/ \d+$/, '')
  return (
    <div className="work" style={{ '--yarn': color } as CSSProperties}>
      <div className="now">
        <div className="where">
          <h3>{nameOf(p)}</h3>
          {p.make > 1 && (
            <span className="copies" role="group" aria-label="Which one">
              {copies.map((ok, i) => <button key={i} aria-pressed={copy === i + 1} aria-label={`${nameOf(p)} ${i + 1} of ${p.make}${ok ? ', made' : ''}`} onClick={() => onCopy(i + 1)}>{ok ? '✓' : i + 1}</button>)}
            </span>
          )}
          {working && <span className="chip">Round {round} of {last}</span>}
        </div>

        {finished ? (
          <>
            <p className="now-line">Finish the {short}</p>
            <ol className="finish">{finishing(p).map((s) => <li key={s}>{s}</li>)}</ol>
          </>
        ) : stopped ? (
          <>
            <p className="now-line">Round {free} was the last free one</p>
            <p className="plain-words">Rounds {free + 1} to {last} {SHOP_OPEN ? 'are' : 'will be'} in the Guided Pattern, with every other piece and how to sew it up. {isExample ? 'Want one of your own?' : 'Your place is kept on this device.'}</p>
            <button className="plain" onClick={another}>Try another piece</button>
          </>
        ) : (
          <>
            <div aria-live="polite">
              <p className="now-line">{p.chart[round - 1].text}</p>
              <p className="plain-words">{told.words}</p>
            </div>
            <p className="count">{before > 0 && before !== now ? <>{before} stitches <span aria-label="become">→</span> <b>{now} stitches</b></> : <b>{now} stitches</b>}{told.run && <span className="soft"> · {told.run}</span>}</p>
            {told.repeats > 1 && (
              <div className="repeats" role="group" aria-label={`Repeats done: ${ticks} of ${told.repeats}`}>
                <span>Repeats</span>
                {Array.from({ length: told.repeats }, (_, i) => <button key={i} aria-label={`Repeat ${i + 1}`} aria-pressed={i < ticks} onClick={() => setTicks(ticks === i + 1 ? i : i + 1)}>{i + 1}</button>)}
              </div>
            )}
            {told.note && <p className="tip">{told.note}</p>}
            {round === free && free < last && <p className="tip">This is the last free round of this piece.</p>}
            {elsewhere && round === 1 && <p className="tip">A new size or gauge is a new pattern, so it starts at round 1. Your place in the other one is kept.</p>}
          </>
        )}
        <div className="follow-bar">
          <button className="second" onClick={() => go(Math.max(1, (finished ? last + 1 : stopped ? free + 1 : round) - 1))} disabled={working && round <= 1}>Back</button>
          {finished ? next && <button className="main" onClick={next.go}>{next.label}</button>
            : stopped ? (isExample ? <Link to="/#upload" className="button main">Add your drawing</Link> : <Link to={`/design/${id}#order`} className="button main">{SHOP_OPEN ? `Get the pattern, ${WHEN}` : 'Full pattern: coming soon'}</Link>)
              : <button className="main" onClick={() => go(round + 1)}>{round < free ? `Next: round ${round + 1}` : free < last ? "What's next" : `Finish the ${short}`}</button>}
        </div>
      </div>

      <RoundList p={p} free={free} round={round} at={at} working={working} ready={ready} go={go} />

      <div className="picture">
        <div className="tabs" role="group" aria-label="Picture">
          <button aria-pressed={shown === 'piece'} onClick={() => { if (fresh) learn(fresh); setTab('piece') }}>The piece</button>
          {working && told.needs.map((n) => <button key={n} aria-pressed={shown === n} onClick={() => setTab(n)}>How to: {TECHNIQUES.find((t) => t.id === n)!.short}</button>)}
        </div>
        <div className={`frame${shown === 'piece' ? ` ${panel}` : ' teaching'}`}>
          {/* Kept running behind a how-to, so it's always at your round. */}
          <div className="piece-3d" hidden={shown !== 'piece'} role="img" aria-label={finished ? `The finished ${name} in 3D` : `${nameOf(p)} in 3D, made up to round ${round}`}>
            <div className={left ? 'mirrored' : undefined}>
              <Suspense fallback={null}><PieceView toy={toy} piece={piece} round={finished ? last : round} color={color} finished={!working} /></Suspense>
            </div>
            <span className="here">{finished ? `The finished ${name}` : stopped ? `Free up to here: round ${free}` : <><i />Round {round}, as it should look</>}</span>
          </div>
          {shown !== 'piece' && <HowTo key={shown} id={shown} left={left} onHide={full ? () => { learn(shown); setTab('piece') } : undefined} />}
        </div>
      </div>
    </div>
  )
}

/** Every round, in a box of its own that keeps your round in view. On a phone: the rounds around yours, and all of them when asked. */
function RoundList({ p, free, round, at, working, ready, go }: { p: ToyPiece; free: number; round: number; at: number; working: boolean; ready: boolean; go: (to: number) => void }) {
  const last = p.counts.length
  const lines = p.lines.filter((l) => l.from <= free)
  const here = lines.findIndex((l) => l.from <= round && round <= l.to)
  const box = useRef<HTMLOListElement>(null)
  const first = useRef(true)
  const [every, setEvery] = useState(false)
  useLayoutEffect(() => {
    const row = box.current?.children[here] as HTMLElement | undefined
    if (!box.current || !row) return
    // Only the box moves, never the page.
    box.current.scrollTo({ top: row.offsetTop - box.current.clientHeight / 3, behavior: first.current || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    first.current = false
  }, [here])
  return (
    <div className={`list${every ? ' every' : ''}`}>
      <h3>All rounds</h3>
      <ol className="rounds tappable" ref={box}>
        {lines.map((l, i) => {
          const to = Math.min(l.to, free), is = working && i === here
          return (
            <li key={l.from} className={`${is ? 'here-line' : to < at ? 'past' : ''}${Math.abs(i - here) <= 1 ? ' near' : ''}`}>
              <button aria-current={is ? 'step' : undefined} aria-label={`Go to round ${l.from}: ${l.text}`} onClick={() => go(l.from)}><span>Rnd {l.from}{to > l.from && `-${to}`}</span><span>{l.text}</span></button>
            </li>
          )
        })}
      </ol>
      <button className="plain more-rounds" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Show fewer' : `All ${free < last ? `${free} free` : last} rounds`}</button>
      <p className="list-foot">{free < last && <>Rounds {free + 1} to {last}: Guided Pattern, {WHEN}.<br /></>}US terms. {ready ? 'Checked by a person.' : 'Not yet checked by a person.'}</p>
    </div>
  )
}

/** The last step: front, eyes, every piece in sewing order, face. */
function SewItUp({ toy, id, picture, ready, isExample }: { toy: Toy; id: string; picture: string; ready: boolean; isExample: boolean }) {
  const eyes = useEyes(toy, picture)
  const steps = assembly(toy, eyes)
  const [ticked, setTicked] = useState<string[]>([])
  return (
    <div className="sew">
      <div>
        <p className="now-line">Sew it up</p>
        <p className="plain-words">{steps.length} steps, once every piece is made: find the front, {eyes && 'place the eyes, '}pin and sew each piece, then the face.</p>
        {!ready && <>
          <p>Where each piece goes, round by round, {SHOP_OPEN ? 'is' : 'will be'} in the Guided Pattern. Here are the first steps.</p>
          {isExample ? <Link to="/#upload" className="button main big">Add your drawing</Link> : <Link to={`/design/${id}#order`} className="button main big">{SHOP_OPEN ? `Get the Guided Pattern, ${WHEN}` : 'Guided Pattern: coming soon'}</Link>}
        </>}
      </div>
      <ol className="sew-steps">
        {steps.slice(0, ready ? undefined : eyes ? 2 : 1).map((s) => (
          <li key={s.title}><label><input type="checkbox" checked={ticked.includes(s.title)} onChange={() => setTicked(ticked.includes(s.title) ? ticked.filter((x) => x !== s.title) : [...ticked, s.title])} /><span><b>{s.title}</b>{s.text}</span></label></li>
        ))}
        {!ready && <li className="soft">{steps.length - (eyes ? 2 : 1)} more steps in the Guided Pattern</li>}
      </ol>
    </div>
  )
}

export function useEyes(toy: Toy | null, picture: string): Eyes | null {
  const [eyes, setEyes] = useState<Eyes | null>(null)
  useEffect(() => {
    if (!toy) return
    let live = true
    eyesOf(picture, toy).catch(() => null).then((e) => { if (live) setEyes(e) })
    return () => { live = false }
  }, [toy, picture])
  return eyes
}

/** A piece seen from the side, magic ring at the bottom, worked out from its stitch counts and filled with yarn up to the round reached. */
function Outline({ piece, color, upTo }: { piece: ToyPiece; color: string; upTo: number }) {
  const { d, level } = useMemo(() => {
    let w = piece.counts
    for (let k = 0; k < 3; k++) w = w.map((c, i) => ((w[i - 1] ?? c) + c * 2 + (w[i + 1] ?? c)) / 4)
    const row = 20 / 22
    const side: [number, number][] = [[0, 0]], ys = [0]
    let y = 0, was = 0
    for (const c of w) {
      const r = c / 2 / Math.PI
      y += Math.sqrt(Math.max(0.03, row * row - (r - was) ** 2))
      side.push([r, y])
      ys.push(y)
      was = r
    }
    const wide = Math.max(...side.map(([r]) => r))
    const s = Math.min(38 / (2 * wide), 42 / y)
    const X = (v: number) => (21 + v * s).toFixed(1), Y = (v: number) => ((46 + y * s) / 2 - v * s).toFixed(1)
    return { d: 'M' + [...side.map(([r, v]) => `${X(r)} ${Y(v)}`), ...[...side].reverse().map(([r, v]) => `${X(-r)} ${Y(v)}`)].join('L') + 'Z', level: ys.map((v) => Number(Y(v))) }
  }, [piece])
  return (
    <svg viewBox="0 0 42 46" aria-hidden="true">
      <path d={d} fill={color} opacity="0.28" />
      <path d={d} fill={color} style={{ clipPath: `inset(${level[Math.min(upTo, level.length - 1)]}px 0 0 0) view-box` }} />
      <path d={d} fill="none" stroke="#2b2d2f" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function Needle({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 42 46" aria-hidden="true" fill="none" strokeLinecap="round">
      <path d="M6 37 30 12" stroke="#2b2d2f" strokeWidth="2.5" />
      <ellipse cx="32" cy="10" rx="2.6" ry="5" transform="rotate(45 32 10)" fill="#fff" stroke="#2b2d2f" strokeWidth="1.5" />
      <path d="M33 9c11 9-11 15 1 23s-10 10-16 7" stroke={color} strokeWidth="2.5" />
    </svg>
  )
}
