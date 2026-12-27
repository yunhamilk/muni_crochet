// The upload box on Home: pick a drawing, check it, answer three questions, wait. Also where
// "Try again with this drawing" lands, with the drawing and its words already filled in.

import { useEffect, useRef, useState } from 'react'
import { inkBounds, toBlackOnWhite } from '../../src/lib/sketch'
import { trackStep } from '../../src/analytics'
import { takeAgain, usedFreeRetry } from './again'
import { AiError, shapeFromDrawing, type Trouble } from './ai'
import { go, newCode, newKey, pretend, SAMPLE_CODE } from './app'
import { yarnHex } from './colors'
import { saveDesign, type Design } from './designs'
import { Human } from './Human'
import { keepOnline, serverStatus, wakeAi } from './online'
import { Link } from './parts'
import { DRAWING_TIPS, NOT_QUITE } from './tips'
import { MARGIN } from './toy'

const SIZE = 1200
/** Size of the cropped square that is kept and sent on. */
const OUT = 800

/** The photo as plain black lines on white, cropped square around the drawing, plus how much of the page is ink. */
function clean(img: ImageBitmap, darkness: number): { picture: string; ink: number } {
  const k = Math.min(1, SIZE / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * k))
  c.height = Math.max(1, Math.round(img.height * k))
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const data = ctx.getImageData(0, 0, c.width, c.height)
  const bw = toBlackOnWhite(data.data, darkness)
  data.data.set(bw)
  ctx.putImageData(data, 0, 0)
  let dark = 0
  for (let i = 0; i < bw.length; i += 4) if (bw[i] === 0) dark++
  const box = inkBounds(bw, c.width, c.height)
  const out = document.createElement('canvas')
  out.width = out.height = OUT
  const o = out.getContext('2d')!
  o.fillStyle = '#fff'
  o.fillRect(0, 0, OUT, OUT)
  if (!box) return { picture: out.toDataURL('image/png'), ink: 0 }
  const scale = OUT / (Math.max(box.width, box.height) * (1 + 2 * MARGIN))
  const [w, h] = [box.width * scale, box.height * scale]
  o.drawImage(c, box.x, box.y, box.width, box.height, (OUT - w) / 2, (OUT - h) / 2, w, h)
  return { picture: out.toDataURL('image/png'), ink: dark / (c.width * c.height) }
}

const usable = (ink: number) => ink > 0.002 && ink < 0.35

type Step = 'pick' | 'form' | 'making' | 'stopped'

export function UploadBox() {
  const [again] = useState(takeAgain)
  const [step, setStep] = useState<Step>(again ? 'form' : 'pick')
  const [img, setImg] = useState<ImageBitmap | null>(null)
  const [darkness, setDarkness] = useState(150)
  const [made, setMade] = useState<{ picture: string; ink: number } | null>(null)
  const [anyway, setAnyway] = useState(false)
  const [what, setWhat] = useState(again?.from.what ?? '')
  const [inches, setInches] = useState(again?.from.inches ?? 8)
  const [over, setOver] = useState(false)
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const { ai } = pretend.use()
  const [trouble, setTrouble] = useState<Trouble>('off')
  const [progress, setProgress] = useState('')
  const [seconds, setSeconds] = useState(0)
  const stop = useRef<AbortController | null>(null)
  const [human, setHuman] = useState<string | null>(null)
  const [server, setServer] = useState<Awaited<ReturnType<typeof serverStatus>> | null>(null)
  useEffect(() => { if (step === 'form') serverStatus(true).then(setServer) }, [step])
  // The AI sleeps when nobody needs it. Start it while the form is being filled in.
  useEffect(() => { if (img) wakeAi() }, [img])

  useEffect(() => { if (img) setMade(clean(img, darkness)) }, [img, darkness])
  useEffect(() => {
    if (again) fetch(again.from.picture).then((r) => r.blob()).then(createImageBitmap).then(setImg, () => setStep('pick'))
  }, [again])
  useEffect(() => {
    if (step !== 'making') return
    const began = Date.now()
    const t = setInterval(() => setSeconds(Math.round((Date.now() - began) / 1000)), 500)
    return () => clearInterval(t)
  }, [step])
  useEffect(() => () => stop.current?.abort(), [])

  const make = async () => {
    if (!made) return
    trackStep('preview-asked')
    setSeconds(0)
    setProgress('Sending your drawing…')
    setStep('making')
    const control = (stop.current = new AbortController())
    try {
      // The test menu can pretend something went wrong.
      if (ai !== 'real') {
        await new Promise((r) => setTimeout(r, 1500))
        throw new AiError(ai, 'Pretend, from the test menu')
      }
      // The same drawing and words with the same seed make the same shape, so a try again needs a new one.
      const seed = again ? Math.floor(Math.random() * 2 ** 31) : 0
      const free = again?.free && again.from.key ? { code: again.from.code, key: again.from.key } : undefined
      const shape = await shapeFromDrawing(made.picture, what.trim(), seed, human, setProgress, control.signal, free)
      if (free) usedFreeRetry(free.code)
      if (control.signal.aborted) return
      trackStep('preview-made')
      const name = what.trim().replace(/^(a|an|the) /i, '')
      const code = newCode()
      const key = newKey()
      const design: Design = { code, key, name: name[0].toUpperCase() + name.slice(1), what: what.trim(), picture: made.picture, inches, color: yarnHex('rose'), shape, made: Date.now(), seed, retryOf: again?.from.code }
      setProgress('Saving your design…')
      const online = await keepOnline(design, key).then(() => true, (e) => { console.warn('not kept online:', e); return false })
      await saveDesign({ ...design, online })
      pretend.set({ ...pretend.get(), design: 'preview' })
      go(`/design/${code}`)
    } catch (e) {
      const why = e instanceof AiError ? e.trouble : 'off'
      trackStep('preview-failed', { why })
      if (why === 'stopped') return setStep('form')
      setTrouble(why)
      setStep('stopped')
    }
  }
  // Keep the top of the box in view as it changes size.
  useEffect(() => { if (step !== 'pick') box.current?.scrollIntoView({ block: 'nearest' }) }, [step])

  const take = async (f: File | undefined) => {
    if (!f) return
    setError('')
    try {
      setImg(await createImageBitmap(f))
      trackStep('drawing-added')
      setAnyway(false)
      setDarkness(150)
      setStep('form')
    } catch {
      setError("We couldn't open that file. Please use a JPG, PNG or WebP picture.")
    }
  }
  const input = (
    <input ref={file} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-label="Choose your drawing"
      onChange={(e) => { take(e.target.files?.[0]); e.target.value = '' }} />
  )
  const choose = () => file.current?.click()

  if (step === 'pick')
    return (
      <div id="upload" className={`drop${over ? ' over' : ''}`} ref={box}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]) }}>
        {input}
        <div className="drop-add">
          <button className="main big" onClick={choose}>Add your drawing</button>
          <p className="soft">Take a photo, pick a file or drop one here.</p>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <div className="drop-tips">
          <h3>Drawings that work best</h3>
          <ul>{DRAWING_TIPS.map((t) => <li key={t}>{t}</li>)}</ul>
          <Link to="/help#drawing-tips">See examples of what works</Link>
        </div>
        <p className="drop-sample">No drawing handy? <button className="plain" onClick={() => {
          pretend.set({ ...pretend.get(), design: 'preview' })
          go(`/design/${SAMPLE_CODE}`)
        }}>Use our bunny drawing</button></p>
      </div>
    )

  if (step === 'making')
    return (
      <div id="upload" className="drop form" ref={box}>
        <h2>Making your preview</h2>
        {made && <img className="mine" src={made.picture} alt="Your drawing" />}
        <p><strong>{progress}</strong> ({seconds} s)</p>
        <p className="soft">Usually under a minute. Keep this page open.</p>
        <button className="second" onClick={() => { stop.current?.abort(); setStep('form') }}>Stop</button>
      </div>
    )

  if (step === 'stopped') {
    const say = {
      limit: ["Today's previews are used up", "We make a set number each day during our beta, and today's are gone. Please come back tomorrow with your drawing. Until then, our examples show what you'd get."],
      toomany: [`That's ${server?.perDay ?? 10} previews today`, "During our beta, each person can make that many a day, so there's room for everyone. Your earlier designs are still in \"Open my design\". Please come back tomorrow."],
      human: ['One more check', "We couldn't tell whether you're a person or a program. Please go back and try again."],
      off: ['Previews are temporarily down', "This is our problem, not your drawing, and it didn't use up one of your previews. Please try again a little later. Our examples and saved designs still work."],
      messy: ['This one needs a person', "We made the 3D shape, but our calculator couldn't split it into pieces we'd want to crochet. There's no sample piece yet and nothing to buy."],
      stopped: ['Stopped', ''],
    }[trouble]
    return (
      <div id="upload" className="drop form" ref={box}>
        <h2>{say[0]}</h2>
        <p>{say[1]}</p>
        {(trouble === 'limit' || trouble === 'toomany' || trouble === 'off') && <p><Link to="/#examples">See the examples</Link></p>}
        <button className="plain" onClick={() => setStep(trouble === 'messy' ? 'pick' : 'form')}>{trouble === 'messy' ? 'Try a simpler drawing' : 'Go back to my drawing'}</button>
      </div>
    )
  }

  const bad = made && !usable(made.ink) && !anyway
  return (
    <div id="upload" className="drop form" ref={box}>
      {input}
      <div className="form-head">
        <h2>Your drawing</h2>
        <button className="plain" onClick={choose}>Change</button>
      </div>
      {again && (
        <div className="note again">
          <p><strong>Trying "{again.from.name}" again.</strong> {again.free ? 'This one is free. ' : ''}The AI starts from a new guess each time, and a clearer description or drawing helps most.</p>
          {again.why.length > 0 && <ul>{NOT_QUITE.filter((r) => again.why.includes(r.why)).map((r) => <li key={r.why}>{r.tip}</li>)}</ul>}
        </div>
      )}
      {made && <img className="mine" src={made.picture} alt="Your drawing as plain black lines" />}
      {bad ? (
        <>
          <p className="error" role="alert">We can't see clear lines in this photo. Try daylight, a plain page and a dark pen, with the whole character in the frame. This didn't use up one of today's previews.</p>
          <div className="row">
            <button className="main" onClick={choose}>Choose another photo</button>
            <button className="second" onClick={() => setAnyway(true)}>Use it anyway</button>
          </div>
        </>
      ) : (
        <form onSubmit={(e) => {
          e.preventDefault()
          make()
        }}>
          <div className="row">
            <span>Are all the lines showing?</span>
            <button type="button" className="plain" onClick={() => setDarkness(Math.max(50, darkness - 25))}>Fewer lines</button>
            <button type="button" className="plain" onClick={() => setDarkness(Math.min(235, darkness + 25))}>More lines</button>
          </div>
          {/* A new tab, so the form stays as it is. */}
          <p className="soft"><a href="/help#drawing-tips" target="_blank" rel="noopener">Drawing tips</a></p>
          <label htmlFor="what">What is it?</label>
          <input id="what" required maxLength={120} value={what} onChange={(e) => setWhat(e.target.value)} aria-describedby="what-help" />
          <p id="what-help" className="soft">For example: a round plush bunny with long ears. The AI reads this with your drawing.</p>
          <fieldset>
            <legend>Finished height</legend>
            <div className="choices">
              {[4, 6, 8, 10].map((n) => (
                <label key={n}><input type="radio" name="height" checked={inches === n} onChange={() => setInches(n)} /><span>{n} in</span></label>
              ))}
            </div>
            <p className="soft">About {Math.round(inches * 2.54)} cm, ears included. For worsted yarn and a 3.5 mm hook. You can change both later.</p>
          </fieldset>
          <label className="agree">
            <input type="checkbox" required />
            <span>This is my drawing or I have permission to use it. I'm happy for the AI services Muni Maker uses to process it. <a href="/help#drawings" target="_blank" rel="noopener">Which ones, and what happens to it</a></span>
          </label>
          {server?.turnstile && <Human sitekey={server.turnstile} onToken={setHuman} />}
          {server?.practice && <p className="note">Practice mode: you'll get one of our saved 3D shapes, not your own drawing in 3D. No AI time is used.</p>}
          <button className="main big" disabled={!!server?.turnstile && !human}>Make my preview</button>
          <p className="soft">{again?.free ? "Free: this doesn't count as one of today's previews." : server ? `You can make ${server.left} more ${server.left === 1 ? 'preview' : 'previews'} today.` : 'Free, up to 10 a day.'}</p>
        </form>
      )}
    </div>
  )
}
