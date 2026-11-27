import { useState } from 'react'
import { ModelViewer } from './stages/ModelViewer'
import { ScanStage } from './stages/ScanStage'
import { PatternStage, type Piece } from './stages/PatternStage'

const STAGES = ['Scan', '3D Model', 'Review', 'Pattern', 'Follow Along'] as const
type Stage = (typeof STAGES)[number]

export default function App() {
  const [stage, setStage] = useState<Stage>('Scan')
  // The cleaned-up drawing (a PNG data URL), shared with later stages.
  const [sketch, setSketch] = useState<string | null>(null)
  // The pattern pieces, filled in once there is a 3D model.
  const [pieces] = useState<Piece[]>([])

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
        {stage === '3D Model' && <ModelViewer />}
        {stage === 'Pattern' && <PatternStage pieces={pieces} />}
        {(stage === 'Review' || stage === 'Follow Along') && <p className="placeholder">{stage}: coming soon</p>}
      </main>
    </div>
  )
}
