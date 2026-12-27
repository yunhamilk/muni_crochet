// The whole pattern, made for printing or "Save as PDF": a cover, every piece
// with its picture, how to sew it up, and the stitches. Only opens once an
// order is marked as ready.

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { encode } from 'uqr'
import { pretend, SITE } from './app'
import { colorOf, yarnName } from './colors'
import { Missing } from './Design'
import { useChoices, useDesign, useToy, type Choices, type Design } from './designs'
import { HIGH, TECHNIQUES, WIDE, type Figure } from './figures'
import { FigureView } from './FigureView'
import { assembly, finishing, tell } from './instructions'
import { useEyes } from './MakeIt'
import { Link, Photographer } from './parts'
import { pieceLabel, pieceTotal, withLabels, type Toy, type ToyPiece } from './toy'
import type { Shot } from './Toy3D'

export function PatternPage({ id, isExample }: { id: string; isExample: boolean }) {
  const design = useDesign(id, isExample)
  if (design === undefined) return <main className="wrap page loading">Opening the pattern…</main>
  return design ? <Locked id={id} design={design} /> : <Missing />
}

function Locked({ id, design: d }: { id: string; design: Design }) {
  const { design: pretended } = pretend.use()
  const ready = d.status === 'ready' || pretended === 'ready'
  const [choices, , gauge] = useChoices(id, d)
  const { toy: plain } = useToy(d, choices.inches, gauge)
  const toy = useMemo(() => plain && withLabels(plain, choices.labels), [plain, choices.labels])
  if (!ready)
    return <main className="wrap narrow page"><h1>{d.name}</h1><p className="intro">The whole pattern opens here once our designer has checked it.</p><Link to={`/design/${id}`}>Back to the design</Link></main>
  return toy ? <Sheet id={id} design={d} toy={toy} choices={choices} /> : <main className="wrap page loading">Counting the stitches…</main>
}

/** On paper, the plain stitch comes before the ones made from it. */
const ON_PAPER = ['ring', 'sc', 'inc', 'dec'].map((id) => TECHNIQUES.find((t) => t.id === id)!)

const VIEWS: { key: string; name: string; toward: [number, number, number] }[] = [
  { key: 'front', name: 'Front', toward: [0, 0, 1] }, { key: 'side', name: 'Side', toward: [1, 0, 0.0001] }, { key: 'back', name: 'Back', toward: [0, 0, -1] },
]

function Sheet({ id, design: d, toy, choices }: { id: string; design: Design; toy: Toy; choices: Choices }) {
  const eyes = useEyes(toy, d.picture)
  const colors = useMemo(() => toy.pieces.map((p) => colorOf(choices.parts, choices.color, p)), [toy, choices.parts, choices.color])
  const shots = useMemo<Shot[]>(() => [...VIEWS.map(({ key, toward }) => ({ key, toward })), ...toy.pieces.map((p, piece) => ({ key: p.name, piece }))], [toy])
  const [taken, setTaken] = useState<Record<string, string>>({})
  const done = shots.filter((s) => taken[s.key]).length
  // Browsers suggest the page's title as the name of the PDF.
  useEffect(() => {
    const was = document.title
    document.title = `${d.name} crochet pattern ${id}`
    return () => { document.title = was }
  }, [d.name, id])

  const yarns = new Map<string, { color: string; pieces: string[] }>()
  toy.pieces.forEach((p, i) => { const name = yarnName(colors[i]); yarns.set(name, { color: colors[i], pieces: [...(yarns.get(name)?.pieces ?? []), pieceLabel(p)] }) })
  const own = choices.own
  const photo = (key: string, alt: string) => (taken[key] ? <img src={taken[key]} alt={alt} /> : <span className="waiting" />)
  return (
    <main className="wrap page pattern-sheet">
      <div className="no-print sheet-bar">
        <Link to={`/design/${id}`}>Back to the design</Link>
        <button className="main" disabled={done < shots.length} onClick={() => window.print()}>{done < shots.length ? `Drawing the pictures, ${done} of ${shots.length}` : 'Print or save as PDF'}</button>
      </div>

      <section className="cover">
        <p className="by">Muni Maker</p>
        <h1>{d.name}</h1>
        <div className="cover-pictures">
          <figure><div className="photo">{photo('front', `${d.name}, as this pattern makes it`)}</div><figcaption>What you'll make (3D preview)</figcaption></figure>
          <figure><div className="photo drawing"><img src={d.picture} alt="The drawing" /></div><figcaption>The drawing it came from</figcaption></figure>
        </div>
        <dl className="cover-facts">
          <div><dt>Height</dt><dd>{Number((toy.heightCm / 2.54).toFixed(1))} in ({Math.round(toy.heightCm)} cm)</dd></div>
          <div><dt>Pieces</dt><dd>{pieceTotal(toy)}</dd></div>
          <div><dt>Level</dt><dd>{toy.skill.word}</dd></div>
          <div><dt>Pattern</dt><dd>{id}</dd></div>
        </dl>
        <div className="cover-more">
          <div>
            <h2>What you need</h2>
            <ul className="needs-list">
              {[...yarns].map(([name, y]) => <li key={name}><i className="dot" style={{ background: y.color }} /><b>{name}</b>{!own && ' worsted (4) yarn'}: {y.pieces.join(', ')}</li>)}
              <li>{own ? 'The yarn and hook from your swatch' : '3.5 mm (US E-4) hook'}</li>
              <li>Stitch marker, yarn needle, pins, scissors, stuffing{eyes ? ', 2 safety eyes or black yarn' : ', black yarn for the face'}</li>
            </ul>
            <p><b>Gauge:</b> {own ? `${own.st} sc and ${own.rows} rounds` : '20 sc and 22 rounds'} in 4 in (10 cm).</p>
          </div>
          <aside className="online">
            <Qr text={`${SITE}/follow/${id}`} />
            <div>
              <h3>Follow Along online</h3>
              <p>One round at a time, with every piece in 3D. It keeps your place.</p>
              <p>Scan this, or open <b>{SITE.replace('https://', '')}</b> and type <b>{id}</b>.</p>
            </div>
          </aside>
        </div>
        <h2>Before you start</h2>
        <p>Work every piece in a spiral with the right side facing you: no joining and no turning. Move a marker up to the first stitch of each round. The number in brackets at the end is how many stitches the round has.</p>
        <p>US terms. <b>sc</b> single crochet. <b>inc</b> 2 sc in one stitch. <b>dec</b> 2 stitches joined into one. <b>(sc 2, inc) x6</b> work what's in the brackets 6 times. The last pages show each stitch.</p>
      </section>

      {toy.pieces.map((p, i) => <PieceSheet key={p.name} p={p} yarn={yarnName(colors[i])} color={colors[i]}>{photo(p.name, `${pieceLabel(p)}, finished`)}</PieceSheet>)}

      <section className="sew-sheet">
        <h2>Sew it up</h2>
        <div className="views">{VIEWS.map((v) => <figure key={v.key}><div className="photo">{photo(v.key, v.name)}</div><figcaption>{v.name}</figcaption></figure>)}</div>
        <ol className="ticks">{assembly(toy, eyes).map((s) => <li key={s.title}><i className="box" /><span><b>{s.title}.</b> {s.text}</span></li>)}</ol>
      </section>

      <section className="stitch-help">
        <h2>The stitches</h2>
        {ON_PAPER.map((t) => (
          <div key={t.id} className="technique">
            <h3>{t.name}</h3>
            <ol>{t.figures.map((f, i) => <li key={f.caption}><PrintedFigure figure={f} /><p><b>{i + 1}.</b> {f.caption}</p></li>)}</ol>
          </div>
        ))}
        <p className="soft">Drawn for right-handers. Left-handed? Follow Along online can turn every figure round.</p>
        <p className="soft">For you to use yourself; please don't share or resell the pattern.</p>
      </section>

      <Suspense fallback={null}><Photographer toy={toy} picture={d.picture} colors={colors} shots={shots} paper={(s) => ('piece' in s ? '#ffffff' : '#cfdde2')} onPicture={(key, jpeg) => setTaken((t) => ({ ...t, [key]: jpeg }))} /></Suspense>
    </main>
  )
}

/** One piece: its picture, its rounds to tick off, and how to finish it. */
function PieceSheet({ p, yarn, color, children }: { p: ToyPiece; yarn: string; color: string; children: React.ReactNode }) {
  // "Start stuffing" goes right under its round.
  const note = p.counts.map((_, i) => ({ round: i + 1, text: tell(p, i + 1).note })).find((n) => n.round > 2 && n.text)
  return (
    <section className={`piece-sheet${p.lines.length > 16 ? ' long' : ''}`}>
      <div className="photo">{children}</div>
      <h2>{pieceLabel(p)}</h2>
      <p><i className="dot" style={{ background: color }} /><b>{yarn}</b> yarn. {p.counts.length} rounds, {Math.max(...p.counts)} stitches at the widest.{p.make > 1 && ` Make ${p.make} the same.`}</p>
      <ol className="ticks round-ticks">
        {p.lines.map((l) => (
          <li key={l.from}><i className="box" /><span>{l.label}</span><span>{l.text}{l.notes.map((n) => <small key={n}>{n}</small>)}{note && l.from <= note.round && note.round <= l.to && <small>{note.text}</small>}</span></li>
        ))}
      </ol>
      <ol className="finish-list">{finishing(p).map((s) => <li key={s}>{s}</li>)}</ol>
    </section>
  )
}

/** A how-to figure as a picture. Its yarn is drawn in many short lengths, and PDF viewers show a hairline between them. */
function PrintedFigure({ figure }: { figure: Figure }) {
  const box = useRef<HTMLDivElement>(null)
  const [png, setPng] = useState('')
  useEffect(() => {
    let live = true
    const svg = box.current?.querySelector('svg')
    if (!svg) return
    const copy = svg.cloneNode(true) as SVGSVGElement
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    copy.setAttribute('width', String(WIDE * 2))
    copy.setAttribute('height', String(HIGH * 2))
    copy.setAttribute('font-family', 'system-ui, sans-serif')
    copy.setAttribute('font-size', '22')
    copy.setAttribute('font-weight', '600')
    const img = new Image()
    img.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
    img.decode().then(() => {
      const c = document.createElement('canvas')
      c.width = WIDE * 2
      c.height = HIGH * 2
      c.getContext('2d')!.drawImage(img, 0, 0)
      if (live) setPng(c.toDataURL('image/png'))
    }).catch(() => { /* the drawing itself is still there */ })
    return () => { live = false }
  }, [figure])
  return png ? <img className="figure" src={png} alt={figure.caption} /> : <div ref={box}><FigureView figure={figure} /></div>
}

function Qr({ text }: { text: string }) {
  const { data, size } = useMemo(() => encode(text, { ecc: 'M', border: 2 }), [text])
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`QR code for ${text}`} shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${size}v${size}H0z`} />
      <path d={data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join('')} />
    </svg>
  )
}
