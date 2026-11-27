import { useState } from 'react'
import { ModelViewer } from './stages/ModelViewer'

const STAGES = ['Scan', '3D Model', 'Review', 'Pattern', 'Follow Along'] as const
type Stage = (typeof STAGES)[number]

export default function App() {
  const [stage, setStage] = useState<Stage>('3D Model')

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
        {stage === '3D Model' ? <ModelViewer /> : <p className="placeholder">{stage}: coming soon</p>}
      </main>
    </div>
  )
}
