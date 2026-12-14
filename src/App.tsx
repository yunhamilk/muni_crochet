import { useMemo, useState } from 'react'
import { ScanStage } from './stages/ScanStage'
import { ModelStage, type Model } from './stages/ModelStage'
import { ReviewStage } from './stages/ReviewStage'
import { PatternStage } from './stages/PatternStage'
import { FollowAlongStage } from './stages/FollowAlongStage'
import { DEFAULT_PLACEMENT, meshQuality, placeMesh, type Placement } from './lib/meshPrep'
import { CustomerMakeIt } from './stages/CustomerMakeIt'
import { CustomerOrder, type Order } from './stages/CustomerOrder'
import { DEFAULT_GAUGE, type Gauge } from './lib/pieces'
import { classicPattern } from './lib/classic'
import { patternFromParts, pieceShapes } from './lib/partPattern'
import { poseAll } from './lib/pose'
import { usePieces } from './stages/usePieces'
import { ETSY_URL } from './config'
import { trackEtsyClick } from './analytics'

const STAGES = ['Scan', '3D Model', 'Review', 'Pattern', 'Follow Along'] as const
type Stage = (typeof STAGES)[number]

export default function App() {
  const [stage, setStage] = useState<Stage>('Scan')
  // The cleaned-up drawing (a PNG data URL), shared with later stages.
  const [sketch, setSketch] = useState<string | null>(null)
  // The 3D model as it came from the AI or a file.
  const [model, setModel] = useState<Model | null>(null)
  // How to stand it up and how big to make it, and the stitch size.
  const [placement, setPlacement] = useState<Placement>(DEFAULT_PLACEMENT)
  const [gauge, setGauge] = useState<Gauge>(DEFAULT_GAUGE)
  const [tidy, setTidy] = useState(true)
  // The customer site's way of writing a pattern: simple round forms (see lib/classic.ts).
  const [classic, setClassic] = useState(false)
  // The customer's order this model came from, if it did.
  const [order, setOrder] = useState<Order | null>(null)

  // The pieces to crochet (found automatically, then adjusted by the user).
  const pieces = usePieces(model?.mesh ?? null)
  // The model stood up and sized in cm. Once the pieces are found, this is the
  // lighter copy they were found on (same shape, far fewer triangles).
  const shown = pieces.partModel?.mesh ?? model?.mesh ?? null
  const placed = useMemo(() => (shown ? placeMesh(shown, placement) : null), [shown, placement])
  // Every piece cut out on its own (holes where other pieces sew on are filled in).
  const shapes = useMemo(
    () => (placed && pieces.partModel && pieces.grouping ? pieceShapes(placed, pieces.grouping) : null),
    [placed, pieces.partModel, pieces.grouping],
  )
  // Where each piece ends up after the user's changes.
  const poses = useMemo(
    () => (shapes && pieces.grouping ? poseAll(shapes.map((s) => s.frame), pieces.grouping.parts.map((p) => p.parent), pieces.edits) : null),
    [shapes, pieces.grouping, pieces.edits],
  )
  // Each piece cut into rounds.
  const pattern = useMemo(
    () => (shapes && pieces.grouping ? patternFromParts(shapes, pieces.grouping, gauge, tidy, pieces.edits) : null),
    [shapes, pieces.grouping, gauge, tidy, pieces.edits],
  )
  const simple = useMemo(
    () => (classic && placed && pieces.grouping ? classicPattern(placed, pieces.grouping, gauge) : null),
    [classic, placed, pieces.grouping, gauge],
  )
  const patternPieces = (simple ?? pattern)?.pieces ?? []
  // Stages with something made in them get a tick in the step bar.
  const finished: Record<Stage, boolean> = {
    Scan: !!sketch,
    '3D Model': !!model,
    Review: !!pattern,
    Pattern: patternPieces.length > 0,
    'Follow Along': false,
  }

  return (
    <div className="app">
      <header>
        <div className="brand">
          <YarnBall />
          <span>Muni Crochet</span>
        </div>
        <nav aria-label="Steps">
          <ol className="steps">
            {STAGES.map((s, i) => {
              const done = s !== stage && finished[s]
              return (
                <li key={s}>
                  <button className={`step${s === stage ? ' active' : ''}${done ? ' done' : ''}`} aria-current={s === stage ? 'step' : undefined} onClick={() => setStage(s)}>
                    <span className="step-dot">{done ? <Tick /> : i + 1}</span>
                    {s}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>
        <a className="shop-link" href={ETSY_URL} target="_blank" rel="noopener" onClick={() => trackEtsyClick('header')}>
          Shop on Etsy
        </a>
      </header>
      <main>
        {stage === 'Scan' && (
          <div>
            <CustomerOrder order={order} onChange={setOrder}
              checked={simple && placed && simple.pieces.length > 0 && model?.source === `order ${order?.code}` ? { heightCm: placement.heightCm, gauge, measured: { pieces: simple.pieces, warnings: simple.warnings, positions: Float32Array.from(placed.positions) } } : null}
              onOpen={(o) => {
              setSketch(o.picture)
              setModel({ mesh: o.mesh, rawMesh: o.mesh, cleanMesh: o.mesh, floatersRemoved: 0, source: `order ${o.code}`, quality: meshQuality(o.mesh), glb: new ArrayBuffer(0) })
              setPlacement({ ...DEFAULT_PLACEMENT, heightCm: o.inches * 2.54 })
              setGauge(o.choices.own ? { stitchWidth: 10.16 / o.choices.own.st, rowHeight: 10.16 / o.choices.own.rows } : DEFAULT_GAUGE)
              setClassic(true)
              setOrder(o)
            }} />
            <ScanStage sketch={sketch} onSketch={setSketch} />
          </div>
        )}
        {stage === '3D Model' && (
          <ModelStage sketch={sketch} model={model} onModel={(m) => {
            // A new model starts upright; toggling the cleanup on the same model keeps your settings.
            if (m.glb !== model?.glb) setPlacement((p) => ({ ...p, up: '+Y', tiltX: 0, tiltZ: 0 }))
            setModel(m)
          }} />
        )}
        {stage === 'Review' && (
          <ReviewStage mesh={placed} placement={placement} onPlacement={setPlacement}
            gauge={gauge} onGauge={setGauge} tidy={tidy} onTidy={setTidy} pattern={pattern} pieces={pieces}
            shapes={shapes} poses={poses} />
        )}
        {stage === 'Pattern' && (
          <div className="pattern-wrap">
            {pattern && pattern.warnings.length > 0 && (
              <div className="warnings" role="note">
                {pattern.warnings.map((w) => <p key={w}>{w}</p>)}
              </div>
            )}
            {pieces.finding && <p className="placeholder">Finding the pieces…</p>}
            {pattern && patternPieces.length > 0 && (
              <p className="muted pattern-summary">
                {placement.heightCm} cm tall · stitch {gauge.stitchWidth} × {gauge.rowHeight} cm · single crochet in continuous rounds
              </p>
            )}
            {pattern && (
              <label className="row small pattern-summary">
                <input type="checkbox" checked={classic} onChange={(e) => setClassic(e.target.checked)} />
                Simple rounds, as on the customer site (it finds its own pieces, so changes made to pieces in Review don't apply)
              </label>
            )}
            {!pieces.finding && <PatternStage pieces={patternPieces} rowHeight={gauge.rowHeight} />}
          </div>
        )}
        {stage === 'Follow Along' && (pieces.finding ? <p className="placeholder">Finding the pieces…</p>
          : simple && placed && simple.pieces.length > 0 ? (
            <CustomerMakeIt pattern={simple} placed={placed} heightCm={placement.heightCm} gauge={gauge} picture={sketch}
              id={`studio-${model?.source ?? ''}`} choices={model?.source === `order ${order?.code}` ? order?.choices : undefined} />
          ) : (
            <>
              {pattern && <p className="row small pattern-summary">This is the detailed pattern, in the studio's own view. <button className="small" onClick={() => setClassic(true)}>Show simple rounds, as customers see them</button></p>}
              <FollowAlongStage pieces={patternPieces} gauge={gauge} />
            </>
          ))}
      </main>
    </div>
  )
}

/** The logo: a ball of yarn with its loose end. */
function YarnBall() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="15" cy="15" r="12" fill="var(--accent)" />
      <g fill="none" stroke="var(--bg)" strokeWidth="1.6" strokeLinecap="round">
        <path d="M6 11c5-2 12-1 17 4" />
        <path d="M5 16c6-2 13 0 17 6" />
        <path d="M8 22c4-1 8 0 11 3" />
        <path d="M12 4c-2 6-1 14 4 22" />
      </g>
      <path d="M25 21c3 2 4 5 2 8" fill="none" stroke="var(--accent)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function Tick() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-label="done">
      <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
