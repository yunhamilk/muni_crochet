import { useMemo, useState } from 'react'
import { ScanStage } from './stages/ScanStage'
import { ModelStage, type Model } from './stages/ModelStage'
import { ReviewStage } from './stages/ReviewStage'
import { PatternStage } from './stages/PatternStage'
import { DEFAULT_PLACEMENT, placeMesh, type Placement } from './lib/meshPrep'
import { DEFAULT_GAUGE, patternFromMesh, type Gauge } from './lib/pieces'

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

  // The model stood up and sized in cm, then cut into rounds and pieces.
  const placed = useMemo(() => (model ? placeMesh(model.mesh, placement) : null), [model, placement])
  const pattern = useMemo(() => (placed ? patternFromMesh(placed, gauge, tidy) : null), [placed, gauge, tidy])
  const pieces = pattern?.pieces ?? []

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
            gauge={gauge} onGauge={setGauge} tidy={tidy} onTidy={setTidy} pattern={pattern} />
        )}
        {stage === 'Pattern' && (
          <div className="pattern-wrap">
            {pattern && pattern.warnings.length > 0 && (
              <div className="warnings" role="note">
                {pattern.warnings.map((w) => <p key={w}>⚠️ {w}</p>)}
              </div>
            )}
            {pattern && pieces.length > 0 && (
              <p className="muted pattern-summary">
                {placement.heightCm} cm tall · stitch {gauge.stitchWidth} × {gauge.rowHeight} cm · single crochet in continuous rounds
              </p>
            )}
            <PatternStage pieces={pieces} />
          </div>
        )}
        {stage === 'Follow Along' && <p className="placeholder">{stage}: coming soon</p>}
      </main>
    </div>
  )
}
