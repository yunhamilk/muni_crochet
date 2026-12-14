// "Your design": the free preview, its code, and the way to Etsy. Examples use the same page.

import { useEffect, useMemo, useRef, useState } from 'react'
import { copy, deleteDate, ETSY_URL, go, pretend, SAMPLE_CODE, SHOP_OPEN, WHEN } from './app'
import { ColorPicker } from './ColorPicker'
import { colorOf, yarnName } from './colors'
import { MakeIt } from './MakeIt'
import { deleteDesign, useChoices, useDesign, useToy, type Design } from './designs'
import type { Example } from './examples'
import { changeOnline, deleteOnline } from './online'
import { CopyCode, Link, OpenByCode, Ticket, Turntable } from './parts'
import { needsPerson, pieceLabel, pieceTotal, withLabels } from './toy'
import { trackEtsyClick } from '../../src/analytics'

export function Missing() {
  return (
    <main className="wrap narrow page">
      <h1>We can't find that design</h1>
      <p>Check the code for typing slips. A code works for 30 days, or for good once you've ordered.</p>
      <OpenByCode />
      <Link to="/#upload">Start a new design</Link>
    </main>
  )
}

export function DesignPage({ id, example }: { id: string; example?: Example }) {
  const found = useDesign(id, !!example)
  if (found === undefined) return <main className="wrap page loading">Opening the design…</main>
  if (!found) return <Missing />
  return <Ready design={found} example={example} />
}

function Ready({ design: d, example }: { design: Design; example?: Example }) {
  const { design: pretended } = pretend.use()
  // The order's real state, unless the test menu pretends another.
  const stage = pretended !== 'preview' ? pretended : d.status === 'ordered' || d.status === 'ready' ? d.status : 'preview'
  const isSample = d.code === SAMPLE_CODE
  const [choices, change, gauge] = useChoices(example ? example.id : d.code, d)
  const { inches, color, own } = choices
  const { toy: plain, busy, failed } = useToy(d, inches, gauge)
  const toy = useMemo(() => plain && withLabels(plain, choices.labels), [plain, choices.labels])
  const colors = toy?.pieces.map((p) => colorOf(choices.parts, color, p)) ?? []
  const asMade = inches === d.inches && !own && toy?.pieces.every((p) => colorOf(choices.parts, color, p) === colorOf(d.parts ?? {}, d.color, p))

  // Keep the online copy in step, so the code always opens (and orders) what's on this page.
  const said = JSON.stringify(choices)
  const first = useRef(said)
  useEffect(() => {
    if (!d.online || !d.key || said === first.current) return
    const t = setTimeout(() => changeOnline(d.code, d.key!, JSON.parse(said)).catch((e) => console.warn('not updated online:', e)), 1200)
    return () => clearTimeout(t)
  }, [said, d.online, d.key, d.code])
  const [looks, setLooks] = useState<'' | 'yes' | 'no'>('')
  const ready = !example && stage === 'ready'

  if (!example && stage === 'waiting')
    return (
      <main className="wrap narrow page">
        <h1>{d.name}</h1>
        <p className="intro">Your drawing is saved. The preview will be here when it's ready.</p>
        <img className="mine" src={d.picture} alt="Your drawing" />
        <Ticket picture={d.picture} name={d.name} code={d.code} />
      </main>
    )

  // Ordered: the pattern is being made (or made) at this size, so it stays as it is.
  const fixed = !example && (d.status === 'ordered' || d.status === 'ready')
  const person = failed || (toy && !d.frozen && needsPerson(toy))

  return (
    <main className="page design">
      <section className="wrap">
        <div className="design-head">
          <h1>{d.name}</h1>
          {example ? <p>This is one of our examples. <Link to="/#upload">Add your drawing</Link></p>
            : <p className="head-code"><strong>{d.code}</strong> <CopyCode code={d.code} className="plain">Copy</CopyCode></p>}
        </div>
        {!example && stage === 'ordered' && <p className="banner">Order received. We're working on your pattern. It will arrive through Etsy within 7 days.</p>}
        {ready && <p className="banner">Your Guided Pattern is ready. Every piece below is open. <Link to={`/follow/${d.code}`}>Start making</Link>, or <Link to={`/pattern/${d.code}`}>the whole pattern to print</Link>.</p>}

        <div className="design-top">
          <figure>
            <div className="sheet"><img src={d.picture} alt="The drawing" /></div>
            <figcaption><span>{example || isSample ? 'The drawing' : 'Your drawing'}</span></figcaption>
            <p className="soft">The pattern makes smooth, round forms, so small details can get lost.{toy?.notes.map((n) => ` ${n}`)}</p>
            {!example && stage === 'preview' && !person && <p>Guided Pattern, {WHEN}: every round, checked by a person. <a href="#order">See what's in it</a></p>}
          </figure>
          <Turntable toy={toy} picture={d.picture} colors={colors} busy={busy} watchable={!person} example={!toy || asMade ? example : undefined} />
          <div className="facts">
            {toy && !person && <p className="sums"><b>{toy.skill.word}</b>: {toy.skill.why}. {pieceTotal(toy)} {pieceTotal(toy) === 1 ? 'piece' : 'pieces'}.</p>}
            {fixed && toy && (
              <>
                <p><b>Height</b> {Number((toy.heightCm / 2.54).toFixed(1))} in ({Math.round(toy.heightCm)} cm)</p>
                <p><b>Yarn</b> {own ? `Your own gauge: ${own.st} stitches, ${own.rows} rounds` : 'Worsted, 3.5 mm hook'}</p>
                <ul className="yarns">{toy.pieces.map((p, i) => <li key={p.name}><i className="dot" style={{ background: colors[i] }} />{pieceLabel(p)}: {yarnName(colors[i])}</li>)}</ul>
                <p className="soft">This is what you ordered, so it stays as it is. Want it in another size? Message us on Etsy.</p>
              </>
            )}
            {!fixed && <><div className="stepper" role="group" aria-label="Finished height">
              <span>Height</span>
              <button className="second" onClick={() => change({ inches: Math.max(4, inches - 1) })} disabled={inches <= 4} aria-label="Shorter">−</button>
              <output>{inches} in ({Math.round(inches * 2.54)} cm)</output>
              <button className="second" onClick={() => change({ inches: Math.min(12, inches + 1) })} disabled={inches >= 12} aria-label="Taller">+</button>
            </div>
            <div className="yarn-row">
              <label htmlFor="yarn">Yarn</label>
              <select id="yarn" value={own ? 'own' : 'worsted'} onChange={(e) => change({ own: e.target.value === 'own' ? { st: 20, rows: 22 } : null })}>
                <option value="worsted">Worsted, 3.5 mm hook</option>
                <option value="own">My own gauge</option>
              </select>
            </div>
            {own && (
              <div className="gauge">
                <p className="soft">In 4 in (10 cm) of single crochet:</p>
                <label>Stitches <input type="number" min={8} max={40} value={own.st || ''} onChange={(e) => change({ own: { ...own, st: +e.target.value } })} /></label>
                <label>Rounds <input type="number" min={8} max={45} value={own.rows || ''} onChange={(e) => change({ own: { ...own, rows: +e.target.value } })} /></label>
              </div>
            )}
            {toy && !person && <ColorPicker toy={toy} choices={choices} change={change} picture={d.picture} what={d.what ?? d.name} auto={!example && !isSample && !!d.key} />}</>}
          </div>
        </div>

        {!example && stage === 'preview' && !isSample && (
          <div className="looks">
            <span>Does it look like your drawing?</span>
            <button className="second" aria-pressed={looks === 'yes'} onClick={() => setLooks('yes')}>Yes, close enough</button>
            <button className="second" aria-pressed={looks === 'no'} onClick={() => setLooks('no')}>Not quite</button>
          </div>
        )}
        {looks === 'no' && <NotQuite />}
        {person && <p className="note">This one needs a person before we can show its pieces. The shape is there, but our calculator couldn't split it into pieces we'd want to crochet.</p>}
      </section>

      {toy && !person
        ? <MakeIt toy={toy} id={example ? example.id : d.code} choices={choices} colors={colors} picture={d.picture} panel={example?.panel ?? 'sky'} ready={ready} isExample={!!example} />
        : <section className="white"><div className="wrap loading">{person ? 'No sample piece yet, and nothing to buy.' : 'Counting the stitches…'}</div></section>}

      {!example && (
        <section className="wrap keep">
          <div>
            <h2>Keep this design</h2>
            <Ticket picture={d.picture} name={d.name} code={d.code} />
            <p>{isSample ? 'This is our sample. Your own drawing gets its own code.' : stage !== 'preview' ? 'Kept for good, because you ordered it.' : `Kept until ${deleteDate(d.made)}, or for good once you order.`}</p>
            {!isSample && (d.online
              ? <p className="soft">Type the code into "Open my design" on any phone or computer. Anyone with the code can open it.</p>
              : <p className="soft">We couldn't keep this one online, so the code opens it only here: same device, same browser.</p>)}
            {!isSample && d.key && <button className="plain" onClick={async () => { if (fixed && !confirm('You ordered this pattern. If you delete it, the web page and Follow Along are gone for good, and we can\'t bring them back. Delete it?')) return; if (d.online) await deleteOnline(d.code, d.key!).catch((e) => console.warn(e)); await deleteDesign(d.code); go('/') }}>Delete this design now</button>}
          </div>
          {stage === 'preview' && !person && toy && <Order code={d.code} attach={!isSample && !d.online} save={() => { if (d.online && d.key) changeOnline(d.code, d.key, choices).catch(() => {}) }} looksWrong={looks === 'no'} inches={inches} rest="Every piece, every round" gauge={own ? `your gauge (${own.st} stitches, ${own.rows} rounds)` : 'worsted yarn'} />}
        </section>
      )}
    </main>
  )
}

function Order({ code, attach, save, inches, rest, gauge, looksWrong }: { code: string; /** The code can't reach us, so the drawing has to come along. */ attach: boolean; save: () => void; inches: number; rest: string; gauge: string; looksWrong: boolean }) {
  const [gone, setGone] = useState(false)
  return (
    <div className="order" id="order">
      <h2>{SHOP_OPEN ? `Get the Guided Pattern, ${WHEN}` : 'The Guided Pattern is coming soon'}</h2>
      <ul>
        <li>{rest}</li>
        <li>A PDF to print or keep offline</li>
        <li>Every step unlocked here in "Make it", through to sewing up</li>
        <li>Read and corrected by a person, sent within 7 days</li>
      </ul>
      <p className="soft">Each part is one colour. Not in it yet: colour changes within a part, and face details. We don't crochet each one first.</p>
      {!SHOP_OPEN && <><p>You can't order it yet. Until then, try the free rounds above, and keep your code to come back to this design.</p><CopyCode code={code}>Copy my design code</CopyCode></>}
      {SHOP_OPEN && <>
      {looksWrong && <p className="note">The preview isn't quite right yet, so try the fixes above first.</p>}
      <ol className="etsy">
        <li>Copy your code: <strong>{code}</strong></li>
        <li>On Etsy, put it in the personalization box or the note with your order{attach && ', and attach your drawing in a message to us'}.</li>
        <li>Pay on Etsy. We send your PDF there.</li>
      </ol>
      <p>We make the version shown on this page: {inches} in tall, {gauge}, in these colours.</p>
      {/* Open Etsy straight away: browsers block a new tab that opens after waiting for the copy. */}
      <a className="button main big" href={ETSY_URL} target="_blank" rel="noopener" onClick={() => { copy(code); save(); trackEtsyClick(code === SAMPLE_CODE ? 'sample' : 'design'); setGone(true) }}>Copy code and open Etsy</a>
      {gone
        ? <p className="note" role="status">Back from Etsy? Your code is still here: <strong>{code}</strong> <CopyCode code={code} className="plain" /></p>
        : <p className="soft">Etsy may open in its own app. This page will still be here.</p>}
      </>}
    </div>
  )
}

const TIPS: [string, string][] = [
  ['A part is missing', 'Close its outline fully, so it reads as a shape and not a loose line.'],
  ['Parts are stuck together', 'Leave a clear gap between the arms and the body.'],
  ['The proportions are off', 'Draw it straight from the front, with nothing hidden behind.'],
  ["It's a different thing entirely", 'Say what it is in a few plain words, like "a round bunny with long ears".'],
]

function NotQuite() {
  const [picked, setPicked] = useState<number[]>([])
  return (
    <div className="not-quite">
      <p>The AI guesses the sides your drawing doesn't show, so it can miss. What's wrong?</p>
      {TIPS.map(([what, tip], i) => (
        <label key={what} className="agree">
          <input type="checkbox" checked={picked.includes(i)} onChange={() => setPicked(picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i])} />
          <span>{what}{picked.includes(i) && <em>{tip}</em>}</span>
        </label>
      ))}
      <Link to="/#upload" className="button second">Try again with a drawing</Link>
      <p className="soft">Counts as 1 of today's previews.</p>
    </div>
  )
}
