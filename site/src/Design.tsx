// "Your design": the free preview, its code, and asking for the full pattern. Examples use the same page.

import { useEffect, useMemo, useRef, useState } from 'react'
import { deleteDate, go, pretend, SAMPLE_CODE, SEND_DAYS } from './app'
import { ColorPicker } from './ColorPicker'
import { colorOf, yarnName } from './colors'
import { MakeIt } from './MakeIt'
import { deleteDesign, saveDesign, useChoices, useDesign, useToy, type Choices, type Design } from './designs'
import type { Example } from './examples'
import { askForPattern, changeOnline, deleteOnline, looksOnline, ServerError } from './online'
import { CopyCode, Link, OpenByCode, Ticket, Turntable } from './parts'
import { needsPerson, pieceLabel, pieceTotal, withLabels } from './toy'
import { trackLooks, trackStep, type Why } from '../../src/analytics'
import { NOT_QUITE } from './tips'
import { freeRetryLeft, tryAgain } from './again'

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
  // Asked for its pattern on this page just now.
  const [asked, setAsked] = useState(false)
  const status = asked ? 'ordered' : d.status
  // The real state, unless the test menu pretends another.
  const stage = pretended !== 'preview' ? pretended : status === 'ordered' || status === 'ready' ? status : 'preview'
  const isSample = d.code === SAMPLE_CODE
  const [choices, change, gauge] = useChoices(example ? example.id : d.code, d)
  const { inches, color, own } = choices
  const { toy: plain, busy, failed } = useToy(d, inches, gauge)
  const toy = useMemo(() => plain && withLabels(plain, choices.labels), [plain, choices.labels])
  const colors = toy?.pieces.map((p) => colorOf(choices.parts, color, p)) ?? []
  const asMade = inches === d.inches && !own && toy?.pieces.every((p) => colorOf(choices.parts, color, p) === colorOf(d.parts ?? {}, d.color, p))

  // Keep the online copy in step, so the code always opens (and asks for) what's on this page.
  const said = JSON.stringify(choices)
  const first = useRef(said)
  useEffect(() => {
    if (!d.online || !d.key || said === first.current) return
    const t = setTimeout(() => changeOnline(d.code, d.key!, JSON.parse(said)).catch((e) => console.warn('not updated online:', e)), 1200)
    return () => clearTimeout(t)
  }, [said, d.online, d.key, d.code])
  const looks = useLooks(d)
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

  // Asked for: the pattern is being checked (or is checked) at this size, so it stays as it is.
  const fixed = !example && (status === 'ordered' || status === 'ready')
  const person = failed || (toy && !d.frozen && needsPerson(toy))

  return (
    <main className="page design">
      <section className="wrap">
        <div className="design-head">
          <h1>{d.name}</h1>
          {example ? <p>This is one of our examples. <Link to="/#upload">Add your drawing</Link></p>
            : <p className="head-code"><strong>{d.code}</strong> <CopyCode code={d.code} className="plain">Copy</CopyCode></p>}
        </div>
        {!example && stage === 'ordered' && <p className="banner">Thanks! Our designer is checking your pattern and will email it to you within {SEND_DAYS} days. Every piece below opens here then too.</p>}
        {ready && <p className="banner">Your Guided Pattern is ready. Every piece below is open. <Link to={`/follow/${d.code}`}>Start making</Link>, or <Link to={`/pattern/${d.code}`}>the whole pattern to print</Link>.</p>}

        <div className="design-top">
          <figure>
            <div className="sheet"><img src={d.picture} alt="The drawing" /></div>
            <figcaption><span>{example || isSample ? 'The drawing' : 'Your drawing'}</span></figcaption>
            <p className="soft">The pattern makes smooth, round forms, so small details can get lost.{toy?.notes.map((n) => ` ${n}`)}</p>
            {!example && stage === 'preview' && !person && <p>The full Guided Pattern is free: every round, checked by our designer. <a href="#order">Ask for it</a></p>}
          </figure>
          <Turntable toy={toy} picture={d.picture} colors={colors} busy={busy} watchable={!person} example={!toy || asMade ? example : undefined} />
          <div className="facts">
            {toy && !person && <p className="sums"><b>{toy.skill.word}</b>: {toy.skill.why}. {pieceTotal(toy)} {pieceTotal(toy) === 1 ? 'piece' : 'pieces'}.</p>}
            {fixed && toy && (
              <>
                <p><b>Height</b> {Number((toy.heightCm / 2.54).toFixed(1))} in ({Math.round(toy.heightCm)} cm)</p>
                <p><b>Yarn</b> {own ? `Your own gauge: ${own.st} stitches, ${own.rows} rounds` : 'Worsted, 3.5 mm hook'}</p>
                <ul className="yarns">{toy.pieces.map((p, i) => <li key={p.name}><i className="dot" style={{ background: colors[i] }} />{pieceLabel(p)}: {yarnName(colors[i])}</li>)}</ul>
                <p className="soft">This is the version you asked for, so it stays as it is. Want it in another size? Reply to our email.</p>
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
            <button className="second" aria-pressed={looks.answer === 'yes'} onClick={() => looks.say('yes')}>Yes, close enough</button>
            <button className="second" aria-pressed={looks.answer === 'no'} onClick={() => looks.say('no')}>Not quite</button>
          </div>
        )}
        {!example && !isSample && stage === 'preview' && looks.answer === 'yes' && toy && !person && (
          <p className="note">Lovely. <button className="plain" onClick={() => document.getElementById('make')?.scrollIntoView({ behavior: 'smooth' })}>Start with the free piece below</button>, and ask for the whole pattern, free, when you're ready.</p>
        )}
        {!example && !isSample && looks.answer === 'no' && <NotQuite design={d} why={looks.why} tick={looks.tick} />}
        {person && <p className="note">This one needs a person before we can show its pieces. The shape is there, but our calculator couldn't split it into pieces we'd want to crochet.</p>}
      </section>

      {toy && !person
        ? <MakeIt toy={toy} id={example ? example.id : d.code} choices={choices} colors={colors} picture={d.picture} panel={example?.panel ?? 'sky'} ready={ready} isExample={!!example} />
        : <section className="white"><div className="wrap loading">{person ? 'No sample piece yet, and no pattern to ask for.' : 'Counting the stitches…'}</div></section>}

      {!example && (
        <section className="wrap keep">
          <div>
            <h2>Keep this design</h2>
            <Ticket picture={d.picture} name={d.name} code={d.code} />
            <p>{isSample ? 'This is our sample. Your own drawing gets its own code.' : stage !== 'preview' ? 'Kept for good, because you asked for its pattern.' : `Kept until ${deleteDate(d.made)}, or for good once you ask for its pattern.`}</p>
            {!isSample && (d.online
              ? <p className="soft">Type the code into "Open my design" on any phone or computer. Anyone with the code can open it.</p>
              : <p className="soft">We couldn't keep this one online, so the code opens it only here: same device, same browser.</p>)}
            {!isSample && d.key && <button className="plain" onClick={async () => { if (fixed && !confirm('You asked for this pattern. If you delete it, the web page and Follow Along are gone for good, and we can\'t bring them back. Delete it?')) return; if (d.online) await deleteOnline(d.code, d.key!).catch((e) => console.warn(e)); await deleteDesign(d.code); go('/') }}>Delete this design now</button>}
          </div>
          {stage === 'preview' && !person && toy && <AskForPattern design={d} choices={choices} isSample={isSample} looksWrong={looks.answer === 'no'} inches={inches} gauge={own ? `your gauge (${own.st} stitches, ${own.rows} rounds)` : 'worsted yarn'} done={() => setAsked(true)} />}
        </section>
      )}
    </main>
  )
}

/** The full Guided Pattern, free: the owner checks it and emails the PDF (decision 45). */
function AskForPattern({ design: d, choices, isSample, looksWrong, inches, gauge, done }: { design: Design; choices: Choices; isSample: boolean; looksWrong: boolean; inches: number; gauge: string; done: () => void }) {
  const [email, setEmail] = useState('')
  const [say, setSay] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true)
    setSay('')
    try {
      await askForPattern(d.code, d.key!, email, choices)
      trackStep('pattern-asked')
      await saveDesign({ ...d, status: 'ordered' })
      done()
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (e) {
      setSay(e instanceof ServerError && e.message === 'bad email' ? "That email doesn't look right. Please check it." : "That didn't go through. Please try again in a moment.")
    }
    setBusy(false)
  }
  // Only the device that made a design, with the design kept online, can ask for its pattern.
  return (
    <div className="order" id="order">
      <h2>Get the full Guided Pattern, free</h2>
      <ul>
        <li>Every piece, every round</li>
        <li>A PDF to print or keep offline</li>
        <li>Every step unlocked here in Follow Along, through to sewing up</li>
        <li>Read and corrected by our designer, emailed within {SEND_DAYS} days</li>
      </ul>
      <p className="soft">Each part is one colour. Not in it yet: colour changes within a part, and face details.</p>
      {looksWrong && <p className="note">The preview isn't quite right yet, so try the fixes above first.</p>}
      {isSample ? <p>This is our sample. Add your own drawing to ask for its pattern.</p>
        : !d.online ? <p>We couldn't keep this design online, so we can't make its pattern. Please make the preview again a little later.</p>
        : !d.key ? <p>Please ask for the pattern on the phone or computer where you made this design.</p>
        : (
          <form onSubmit={(e) => { e.preventDefault(); send() }}>
            <p>We make the version shown on this page: {inches} in tall, {gauge}, in these colours.</p>
            <label htmlFor="email">Your email</label>
            <div className="joined">
              <input id="email" type="email" autoComplete="email" required maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="main" disabled={busy}>Send me the pattern</button>
            </div>
            {say && <p className="error" role="alert">{say}</p>}
            <p className="soft">We use your email only to send this pattern, and delete it from our site once it's sent.</p>
          </form>
        )}
    </div>
  )
}

type Looks = { answer: '' | 'yes' | 'no'; why: Why[] }
/** "Does it look like your drawing?": remembered on this device, counted, and kept with the design online. */
function useLooks(d: Design) {
  const where = `muniLooks:${d.code}`
  const [looks, setLooks] = useState<Looks>(() => { try { return { answer: '', why: [], ...JSON.parse(localStorage.getItem(where) ?? '{}') } } catch { return { answer: '', why: [] } } })
  const keep = (next: Looks) => {
    setLooks(next)
    try { localStorage.setItem(where, JSON.stringify(next)) } catch { /* private window */ }
    if (d.online && d.key && next.answer) looksOnline(d.code, d.key, next.answer, next.why).catch((e) => console.warn('answer not kept online:', e))
  }
  return {
    ...looks,
    say: (answer: 'yes' | 'no') => { if (answer !== looks.answer) { trackLooks(answer); keep({ ...looks, answer }) } },
    tick: (why: Why) => {
      if (looks.why.includes(why)) return keep({ ...looks, why: looks.why.filter((w) => w !== why) })
      trackLooks(why)
      keep({ ...looks, why: [...looks.why, why] })
    },
  }
}

function NotQuite({ design: d, why, tick }: { design: Design; why: Why[]; tick: (why: Why) => void }) {
  // The server lets the maker of an online design try it again once for free.
  const free = freeRetryLeft(d)
  return (
    <div className="not-quite">
      <p>The AI guesses the sides your drawing doesn't show, so it can miss. What's wrong?</p>
      {NOT_QUITE.map((r) => (
        <label key={r.why} className="agree">
          <input type="checkbox" checked={why.includes(r.why)} onChange={() => tick(r.why)} />
          <span>{r.what}{why.includes(r.why) && <em>{r.tip}</em>}</span>
        </label>
      ))}
      <div className="row">
        <button className="main" onClick={() => tryAgain(d, why, free)}>Try again with this drawing</button>
        <Link to="/#upload" className="button second">Use a new drawing</Link>
      </div>
      <p className="soft">{free ? 'Trying this drawing again is free once. A new drawing counts as 1 of today\'s previews.' : 'Counts as 1 of today\'s previews.'}</p>
      {d.online && <p className="soft">We may look at this design to see what went wrong, so we can make previews better.</p>}
    </div>
  )
}
