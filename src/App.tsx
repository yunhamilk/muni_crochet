import { useMemo, useState } from 'react'
import { ScanStage } from './stages/ScanStage'
import { ModelStage, type Model } from './stages/ModelStage'
import { ReviewStage } from './stages/ReviewStage'
import { PatternStage } from './stages/PatternStage'
import { FollowAlongStage } from './stages/FollowAlongStage'
import { DEFAULT_PLACEMENT, placeMesh, type Placement } from './lib/meshPrep'
import { DEFAULT_GAUGE, type Gauge } from './lib/pieces'
import { patternFromParts, pieceShapes } from './lib/partPattern'
import { poseAll } from './lib/pose'
import { usePieces } from './stages/usePieces'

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
  const patternPieces = pattern?.pieces ?? []

  return (
    <div className="app">
      <header>
        <h1>Crochet Designer</h1>
        <nav>
          {STAGES.map((s, i) => (
            <button key={s} className={s === stage ? 'active' : ''} onClick={() => setStage(s)}>
              {i + 1}. {s}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {stage === 'Scan' && <ScanStage sketch={sketch} onSketch={setSketch} />}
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
                {pattern.warnings.map((w) => <p key={w}>⚠️ {w}</p>)}
              </div>
            )}
            {pieces.finding && <p className="placeholder">Finding the pieces…</p>}
            {pattern && patternPieces.length > 0 && (
              <p className="muted pattern-summary">
                {placement.heightCm} cm tall · stitch {gauge.stitchWidth} × {gauge.rowHeight} cm · single crochet in continuous rounds
              </p>
            )}
            {!pieces.finding && <PatternStage pieces={patternPieces} rowHeight={gauge.rowHeight} />}
          </div>
        )}
        {stage === 'Follow Along' && (pieces.finding ? <p className="placeholder">Finding the pieces…</p> : <FollowAlongStage pieces={patternPieces} gauge={gauge} />)}
      </main>
    </div>
  )
}
