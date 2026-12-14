// Building blocks used on several pages.

import { trackStep } from '../../src/analytics'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { copy, go, PREVIEW_LABEL, SAMPLE_CODE, tidyCode } from './app'
import { findDesign, myDesigns, type Design } from './designs'
import type { Example } from './examples'
import { finishText, makingOf, pieceLabel, type Toy } from './toy'

const ToyView = lazy(() => import('./Toy3D').then((m) => ({ default: m.ToyView })))
export const PieceView = lazy(() => import('./Toy3D').then((m) => ({ default: m.PieceView })))
export const Photographer = lazy(() => import('./Toy3D').then((m) => ({ default: m.Photographer })))

/** The logo: a ball of yarn with its loose end (the same one the studio uses). */
export function YarnBall() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="15" cy="15" r="12" fill="#c76b86" />
      <g fill="none" stroke="#fdf8f4" strokeWidth="1.6" strokeLinecap="round">
        <path d="M6 11c5-2 12-1 17 4" />
        <path d="M5 16c6-2 13 0 17 6" />
        <path d="M8 22c4-1 8 0 11 3" />
        <path d="M12 4c-2 6-1 14 4 22" />
      </g>
      <path d="M25 21c3 2 4 5 2 8" fill="none" stroke="#c76b86" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <a href={to} className={className} onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return
      e.preventDefault()
      go(to)
    }}>{children}</a>
  )
}

/** The drawing and its preview, touching, at the same size and angle. */
export function Pair({ example, hero = false }: { example: Example; hero?: boolean }) {
  const picture = `/examples/${example.id}.png`
  return (
    <div className={`pair${hero ? ' hero-pair' : ''}`}>
      <div className="sheet"><img src={picture} width={800} height={800} loading={hero ? 'eager' : 'lazy'} alt={`Line drawing: ${example.name.toLowerCase()}`} /></div>
      <div className={`panel ${example.panel}`}>
        {hero && <img className="under" src={picture} alt="" />}
        <Still example={example} lazy={!hero} />
      </div>
    </div>
  )
}

function Still({ example, lazy = false }: { example: Example; lazy?: boolean }) {
  return <img className="still" src={`/examples/${example.id}.webp`} width={960} height={960} loading={lazy ? 'lazy' : 'eager'} alt={`3D preview: ${example.name.toLowerCase()} in crochet stitches`} />
}

/** The preview, which can be turned. Examples show a picture first and load the 3D view only when asked. */
export function Turntable({ toy, picture, colors, busy, watchable, example }: { toy: Toy | null; /** Offer the animation of it being made. */ watchable: boolean; picture: string; colors: string[]; busy: boolean; example?: Example }) {
  const [asked, setAsked] = useState(false)
  const on = asked || !example
  const [angle, setAngle] = useState(0)

  // Watch the pieces being made.
  const moments = useMemo(() => (toy ? makingOf(toy) : []), [toy])
  const [at, setAt] = useState<number | null>(null)
  const [played, setPlayed] = useState(false)
  const calm = useMemo(() => matchMedia('(prefers-reduced-motion: reduce)').matches, [])
  useEffect(() => { setAt(null) }, [toy])
  useEffect(() => {
    if (at === null || calm) return
    const began = performance.now()
    let frame = 0
    const tick = () => {
      let ms = performance.now() - began
      const i = moments.findIndex((m) => (ms -= m.ms) < 0)
      setAt(i < 0 ? null : i)
      if (i >= 0) frame = requestAnimationFrame(tick)
      else setPlayed(true)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // Starts and stops with `at` becoming a number or null, not on every step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at === null, calm, moments])
  const watching = at !== null
  const moment = watching ? moments[at] : null
  // With reduced motion, one still picture per piece instead.
  const lastOf = (piece: number) => moments.findLastIndex((m) => m.piece === piece)
  const watch = () => {
    setAsked(true)
    setAngle(0)
    setAt(calm ? lastOf(0) : 0)
  }
  const nextPiece = () => {
    const n = lastOf(moment!.piece + 1)
    setAt(n < 0 ? null : n)
    if (n < 0) setPlayed(true)
  }
  const doing = moment && toy ? toy.pieces[moment.piece] : null
  return (
    <figure className="turntable">
      <div className={`panel ${example?.panel ?? 'sky'}`} role="img" aria-label="3D preview in crochet stitches">
        {on && toy
          ? <Suspense fallback={<p className="wait">Drawing the stitches…</p>}><ToyView toy={toy} picture={picture} colors={colors} angle={angle} making={moment} /></Suspense>
          : example ? <Still example={example} /> : <p className="wait">Counting the stitches…</p>}
        {doing && <p className="wait busy" role="status">{pieceLabel(doing)}</p>}
        {busy && toy && !doing && <p className="wait busy" role="status">Counting the stitches again…</p>}
      </div>
      <figcaption>
        <span>{PREVIEW_LABEL}</span>
        {on ? (
          <span className="turns">
            <button className="plain" onClick={() => setAngle(angle - 45)} aria-label="Turn left">Left</button>
            <button className="plain" onClick={() => setAngle(angle + 45)} aria-label="Turn right">Right</button>
          </span>
        ) : <button className="plain" onClick={() => setAsked(true)}>Turn it around</button>}
      </figcaption>
      {watchable && (
        <div className="row">
          <button className="plain" disabled={!toy || busy} onClick={watching ? () => setAt(null) : watch}>{watching ? 'Stop' : played ? 'Play again' : 'Watch the pieces being made'}</button>
          {watching && calm && <button className="second" onClick={nextPiece}>Next piece</button>}
        </div>
      )}
      {played && !watching && <p className="soft">The face comes from the drawing. It isn't in the pattern yet.</p>}
    </figure>
  )
}

/** A button that copies a code and says so. */
export function CopyCode({ code = SAMPLE_CODE, className = 'second', children = 'Copy code' }: { code?: string; className?: string; children?: ReactNode }) {
  const [said, setSaid] = useState<'' | 'yes' | 'no'>('')
  useEffect(() => {
    if (said !== 'yes') return
    const t = setTimeout(() => setSaid(''), 3000)
    return () => clearTimeout(t)
  }, [said])
  return (
    <>
      <button className={className} onClick={async () => { trackStep('code-copied', { where: code === SAMPLE_CODE ? 'sample' : 'design' }); setSaid((await copy(code)) ? 'yes' : 'no') }}>{said === 'yes' ? 'Copied' : children}</button>
      <span role="status" className={said === 'no' ? 'note' : 'sr-only'}>
        {said === 'yes' ? 'Code copied' : said === 'no' ? "We couldn't copy it for you. Press and hold the code to copy it." : ''}
      </span>
    </>
  )
}

/** The paper tag a design's code is written on. */
export function Ticket({ name, picture, code = SAMPLE_CODE, sample = false }: { name: string; picture: string; code?: string; sample?: boolean }) {
  return (
    <div className="ticket">
      <div className="ticket-art"><img src={picture} alt="" /></div>
      <div className="ticket-words">
        <span>{name}</span>
        <strong className="code">{code}</strong>
        {sample ? <span className="soft">Sample code</span> : <CopyCode code={code} />}
      </div>
    </div>
  )
}

export function OpenByCode({ onOpen }: { onOpen?: () => void }) {
  const [text, setText] = useState('')
  const [missing, setMissing] = useState(false)
  return (
    <form className="open-code" onSubmit={async (e) => {
      e.preventDefault()
      const code = tidyCode(text)
      if (!(await findDesign(code).catch(() => null))) return setMissing(true)
      setMissing(false)
      onOpen?.()
      go(`/design/${code}`)
    }}>
      <label htmlFor={onOpen ? 'code-dialog' : 'code-page'}>Your design code</label>
      <div className="joined">
        <input id={onOpen ? 'code-dialog' : 'code-page'} value={text} onChange={(e) => { setText(e.target.value); setMissing(false) }}
          placeholder="MUNI-" autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-invalid={missing} />
        <button className="second">Open</button>
      </div>
      {missing
        ? <p className="error" role="alert">We can't find that code. Codes never use the letters O or I, or the numbers 0 or 1. A code works for 30 days, or for good once you've ordered.</p>
        : <p className="soft">Small letters are fine, and you can leave out the dashes.</p>}
    </form>
  )
}

/** Designs made in this browser. */
export function MyDesigns({ onOpen }: { onOpen: () => void }) {
  const [list, setList] = useState<Design[]>([])
  useEffect(() => { myDesigns().then(setList) }, [])
  if (!list.length) return null
  return (
    <>
      <h3>On this device</h3>
      <ul className="my-designs">
        {list.map((d) => <li key={d.code}><img src={d.picture} alt="" /><span>{d.name}<br /><span className="soft">{d.code}</span></span><button className="second" onClick={() => { onOpen(); go(`/design/${d.code}`) }}>Open</button></li>)}
      </ul>
    </>
  )
}

const HOW: [RegExp, string, string][] = [
  [/magic ring/, 'Magic ring', 'Wrap the yarn into a loop, work 6 single crochet (sc) into it, then pull the tail to close the hole.'],
  [/short row/, 'Short rows', 'Work only across the stitches named, turn, chain 1 and work back. Repeat as written, then carry on round.'],
  [/ch \d/, 'Opening (ch, skip)', 'Chain the number given and skip that many stitches. In the next round, work into the chains. Another piece is sewn over this gap.'],
  [/inc/, 'Increase (inc)', 'Work 2 stitches into the same stitch. "hdc inc" and "dc inc" are the same with taller stitches.'],
  [/dec|2tog/, 'Decrease (dec)', 'Pick up the front loop of each of the next 2 stitches, yarn over and pull through both, then finish as one sc. "hdc2tog" and "dc2tog" join 2 taller stitches into one.'],
  [/hdc/, 'Half double crochet (hdc)', 'Yarn over first, hook through the stitch, pull up a loop, then yarn over and pull through all 3 loops.'],
  [/(^|[^h])dc/, 'Double crochet (dc)', 'Yarn over, hook through the stitch, pull up a loop, then yarn over and pull through 2 loops, twice.'],
  [/sc/, 'Single crochet (sc)', 'Hook through the next stitch, pull up a loop, yarn over, and pull through both loops.'],
]

/** Read and watch one piece being made, round by round. */
export function Follow({ toy, piece, color, panel = 'sky', upTo, start = 1, listen}: {
  toy: Toy; piece: number; color: string; panel?: string; /** The last round that is free to follow. */ upTo?: number; start?: number; listen?: (round: number) => void
}) {
  const p = toy.pieces[piece]
  const total = upTo ?? p.counts.length
  const [round, setRound] = useState(Math.min(total, start))
  const [near, setNear] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  // The 3D part loads only when it is about to be seen.
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); o.disconnect() } }, { rootMargin: '200px' })
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])
  useEffect(() => { listen?.(round) }, [round, listen])

  const text = p.chart[round - 1].text
  const hows = HOW.filter(([test]) => test.test(text))
  const step = (to: number) => setRound(Math.max(1, Math.min(total, to)))
  return (
    <div className="follow">
      <div ref={box} className={`panel follow-view ${panel}`} role="img" aria-label={`${p.name} in 3D, made up to round ${round} of ${total}`}>
        {near && <Suspense fallback={null}><PieceView toy={toy} piece={piece} round={round} color={color} /></Suspense>}
        <span className="here"><i />Round {round}, as it should look</span>
      </div>
      <div className="follow-words">
        <p className="soft">Round {round} of {total}</p>
        <p className="now-line" aria-live="polite">{text}</p>
        <p>{p.counts[round - 1]} stitches when you finish</p>
        {round === p.counts.length && <p>Last round. {finishText(p)}</p>}
        {(p.chart[round - 1].notes ?? []).map((n) => <p key={n} className="soft">{n}</p>)}
        <div className="hows">{hows.map(([, name, words]) => <details key={name} className="how"><summary>{name}</summary><p>{words}</p></details>)}</div>
        <div className="steps">
          <button className="second" onClick={() => step(round - 1)} disabled={round === 1}>Back</button>
          <button className="main" onClick={() => step(round + 1)} disabled={round === total}>Next</button>
        </div>
      </div>
    </div>
  )
}

/** A piece written out, with the current round marked if there is one. */
export function Rounds({ toy, piece, round, upTo = Infinity }: { toy: Toy; piece: number; round?: number; upTo?: number }) {
  return (
    <ol className="rounds">
      {toy.pieces[piece].lines.filter((l) => l.from <= upTo).map((l) => {
        const here = round !== undefined && l.from <= round && round <= l.to
        return (
          <li key={l.from} className={here ? 'here-line' : undefined} aria-current={here ? 'step' : undefined}>
            <span>{l.to > upTo ? (l.from === upTo ? `Rnd ${upTo}` : `Rnd ${l.from}-${upTo}`) : l.label}</span><span>{l.text}{l.notes.map((n) => <span key={n} className="round-note">{n}</span>)}</span>
          </li>
        )
      })}
    </ol>
  )
}
