import { useEffect, useRef, useState } from 'react'
import { PREVIEW_LABEL, PRICE, SHOP_OPEN, WHEN } from './app'
import { colorOf } from './colors'
import { useDesign, useToy } from './designs'
import { exampleById, EXAMPLES, HERO, type Example } from './examples'
import { Follow, Link, OpenByCode, Pair, Rounds, Ticket } from './parts'
import { finishText, pieceLabel } from './toy'
import { UploadBox } from './Upload'

const FIRST = 6
const hero = exampleById(HERO)!

/** The bunny's pair, whose preview can play a recording of it being made (scripts/record-clip.mjs). */
function Clip({ example }: { example: Example }) {
  const video = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<'' | 'playing' | 'played'>('')
  const play = () => {
    setState('playing')
    if (video.current) video.current.currentTime = 0
    video.current?.play().catch(() => setState(''))
  }
  return (
    <div className="clip">
      <Pair example={example} />
      <video ref={video} src={`/examples/${example.id}-making.mp4`} muted playsInline preload="none" hidden={!state} onEnded={() => setState('played')} aria-label="The pieces of the bunny being made, round by round" />
      <button className="second" onClick={() => { if (state === 'playing') { video.current?.pause(); setState('') } else play() }}>{state === 'playing' ? 'Stop' : state ? 'Play again' : 'Watch it being made'}</button>
    </div>
  )
}

function Card({ example }: { example: Example }) {
  return (
    <article className="example">
      {example.id === HERO ? <Clip example={example} /> : <Pair example={example} />}
      <h3>{example.name}</h3>
      <p>{example.inches} in tall</p>
      <p className="soft">{PREVIEW_LABEL}</p>
      <Link to={`/example/${example.id}`}>See this design</Link>
    </article>
  )
}

/** One real piece, written out and playable side by side. */
function ReadAndFollow() {
  const design = useDesign(HERO, true)
  const { toy, failed } = useToy(design, hero.inches)
  const [round, setRound] = useState(4)
  const lead = "Every ball starts 6, 12, 18, so here is a complete piece of the bunny instead, start to finish."
  return (
    <section id="read" className="white">
      <div className="wrap read">
        <div>
          <h2>Read a whole piece</h2>
          <p className="lead">{lead}</p>
          {toy ? (
            <>
              <h3>{pieceLabel(toy.pieces[toy.free.whole])}</h3>
              <Rounds toy={toy} piece={toy.free.whole} round={round} />
              <p>{finishText(toy.pieces[toy.free.whole])}</p>
              <p className="soft">US terms. Calculated, not yet crocheted.</p>
            </>
          ) : <div className="loading">{failed || design === null ? "This didn't load. Try refreshing the page." : 'Counting the stitches…'}</div>}
        </div>
        <div>
          <h2>Follow along while you crochet</h2>
          <p className="lead">The piece grows as you go. The round you're on is yellow here and in the written pattern.</p>
          {toy ? <Follow toy={toy} piece={toy.free.whole} color={colorOf(hero.parts ?? {}, hero.color, toy.pieces[toy.free.whole])} panel={hero.panel} start={4} listen={setRound} /> : <div className="panel sky follow-view" />}
        </div>
      </div>
    </section>
  )
}

export function Home() {
  const [all, setAll] = useState(false)
  const [plays, setPlays] = useState(0)
  return (
    <main>
      <section className="hero wrap">
        <div className="hero-words">
          <h1>Your character drawing, worked out in rounds</h1>
          <p className="intro">Upload a line drawing. See it in 3D with its size, its piece list and the first third of the pattern. Free, no account.</p>
          <UploadBox />
          <p className="terms">{SHOP_OPEN ? `The full Guided Pattern is ${PRICE} on Etsy.` : 'The full Guided Pattern is coming soon.'} AI makes the 3D shape. <Link to="/help#drawings">How we use your drawing</Link></p>
        </div>
        <div className="hero-art">
          <Pair key={plays} example={hero} hero />
          <div className="under-pair">
            <span>{PREVIEW_LABEL}</span>
            <button className="plain replay" onClick={() => setPlays(plays + 1)}>Play again</button>
          </div>
          <Ticket picture={`/examples/${HERO}.png`} name="Every design gets its own code" sample />
        </div>
      </section>

      <section id="examples" className="wrap">
        <h2>Drawings in, patterns out</h2>
        <p className="lead">Simple sketches, put through the same steps yours will go through. We picked ones that came out well, and didn't touch them up by hand. Photos of crocheted ones will replace them as they're made.</p>
        <div className="examples">
          {EXAMPLES.slice(0, all ? undefined : FIRST).map((e) => <Card key={e.id} example={e} />)}
        </div>
        {!all && EXAMPLES.length > FIRST && <button className="second" onClick={() => setAll(true)}>Show {EXAMPLES.length - FIRST} more</button>}
      </section>

      <ReadAndFollow />

      <section id="code" className="wrap code-section">
        <div>
          <h2>One code keeps your design</h2>
          <ol className="how-code">
            <li><strong>Upload a drawing.</strong> The preview page gets its own code.</li>
            <li><strong>Come back with it</strong> any time in the next 30 days.</li>
            <li><strong>Want the full pattern?</strong> {SHOP_OPEN ? 'Send the code with your Etsy order.' : "It's coming soon."}</li>
          </ol>
        </div>
        <div>
          <Ticket picture={`/examples/${HERO}.png`} name={hero.name} sample />
          <OpenByCode />
        </div>
      </section>

      <section id="free" className="wrap">
        <h2>What's free, what's {WHEN}</h2>
        <div className="offers">
          <div>
            <h3>Free, here</h3>
            <ul>
              <li>A 3D preview you can turn</li>
              <li>Colour themes, or your own colour for every part</li>
              <li>Finished size and skill level</li>
              <li>A list of every piece</li>
              <li>A short animation of every piece being made</li>
              <li>One small piece written out, start to finish</li>
              <li>The first third of every other piece</li>
            </ul>
          </div>
          <div className="paid">
            <h3>Guided Pattern, {SHOP_OPEN ? `${PRICE} on Etsy` : WHEN}</h3>
            <ul>
              <li>Every piece, every round, as a PDF</li>
              <li>Follow every step here on the site, through to sewing up</li>
              <li>Read and corrected by a person before we send it</li>
              <li>Sent within 7 days of your order</li>
            </ul>
            <p className="soft">Each part is one colour. Not in it yet: colour changes within a part, and face details.</p>
          </div>
          <div>
            <h3>Yarn kit</h3>
            <p>The pattern with everything you need to make it. Coming later, not for sale yet.</p>
          </div>
        </div>
      </section>

      <section id="know" className="wrap know">
        <h2>Good to know</h2>
        <Questions />
      </section>

      <section className="wrap last">
        <h2>Got a character in a sketchbook?</h2>
        <Link to="/#upload" className="button main big">Add your drawing</Link>
      </section>
      <StickyUpload />
    </main>
  )
}

function StickyUpload() {
  // Hidden while the upload box itself is on screen.
  const [hidden, setHidden] = useState(true)
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => setHidden(e.isIntersecting))
    const hero = document.querySelector('.hero')
    if (hero) o.observe(hero)
    return () => o.disconnect()
  }, [])
  if (hidden) return null
  return <div className="sticky"><Link to="/#upload" className="button main">Add your drawing</Link></div>
}

export function Questions() {
  return (
    <div className="questions">
      <details><summary>Which drawings work best?</summary><p>One character, seen from the front, with dark lines on plain paper. Rounded bodies and clear limbs work best. Thin tails, hair, loose clothing and overlapping limbs often don't.</p></details>
      <details><summary>Where is AI used?</summary><p>AI turns your drawing into a 3D shape and suggests colours. Our stitch calculator, which is ordinary software, writes the rounds. A person checks every pattern we sell: we read every round and fix the piece shapes. We don't crochet each one first.</p></details>
      <details><summary>Has anyone crocheted these?</summary><p>Not yet. The pictures are 3D previews. We'll add photos of real ones when they've been made.</p></details>
      <details><summary>What happens to my drawing?</summary><p>The AI services we use look at it to make the 3D shape and suggest colours. It's kept with your design for 30 days, or until you delete it, and only someone with the code can open it. <Link to="/help#drawings">More about this</Link></p></details>
    </div>
  )
}
