import { useEffect, useRef, useState } from 'react'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ModelViewer } from './ModelViewer'
import { meshDataFromObject, meshQuality, removeFloaters } from '../lib/meshPrep'
import type { MeshData } from '../lib/slice'
import { generate3D, sketchToBlob } from '../lib/tripoSpace'

/** The current 3D model and where it came from. */
export interface Model {
  /** The mesh used from here on (floating bits removed, unless the user chose to keep them). */
  mesh: MeshData
  /** The mesh exactly as it came from the AI or file, and the cleaned-up version. */
  rawMesh: MeshData
  cleanMesh: MeshData
  /** How many small floating bits the cleanup found. */
  floatersRemoved: number
  source: string
  quality: ReturnType<typeof meshQuality>
  /** The original file, so the user can save it. */
  glb: ArrayBuffer
}

interface Props {
  sketch: string | null
  model: Model | null
  onModel: (m: Model) => void
}

/** Read a .glb file into one merged mesh, with small floating bits removed. */
async function modelFromGlb(glb: ArrayBuffer, source: string): Promise<Model> {
  const gltf = await new GLTFLoader().parseAsync(glb, '')
  const rawMesh = meshDataFromObject(gltf.scene)
  if (rawMesh.positions.length === 0) throw new Error('That file has no 3D shapes in it.')
  const { mesh: cleanMesh, removed } = removeFloaters(rawMesh)
  return { mesh: cleanMesh, rawMesh, cleanMesh, floatersRemoved: removed, source, quality: meshQuality(cleanMesh), glb }
}

/** Switch between the cleaned-up mesh and the original one. */
function withFloaters(model: Model, keep: boolean): Model {
  const mesh = keep ? model.rawMesh : model.cleanMesh
  return { ...model, mesh, quality: meshQuality(mesh) }
}

export function ModelStage({ sketch, model, onModel }: Props) {
  const [prompt, setPrompt] = useState('')
  const [confidence, setConfidence] = useState(0.4)
  const [seed, setSeed] = useState(0)
  // Optional Hugging Face token, remembered on this computer only.
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem('hfToken') ?? ''
    } catch {
      return ''
    }
  })
  const saveToken = (t: string) => {
    setToken(t)
    try {
      localStorage.setItem('hfToken', t)
    } catch {
      // private window etc.: just don't remember it
    }
  }
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  // Tick a timer while waiting, so it's clear something is happening.
  useEffect(() => {
    if (!busy) return
    const t0 = Date.now()
    const id = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 500)
    return () => clearInterval(id)
  }, [busy])

  const onGenerate = async () => {
    if (!sketch) return
    setBusy(true)
    setError(null)
    setElapsed(0)
    abort.current = new AbortController()
    try {
      const result = await generate3D({
        sketch: await sketchToBlob(sketch),
        prompt,
        scribbleConfidence: confidence,
        seed,
        onProgress: setProgress,
        signal: abort.current.signal,
        token: token.trim(),
      })
      setProgress('Reading the model…')
      const m = await modelFromGlb(result.glb, `AI (seed ${seed}, "${result.promptUsed}", ${result.seconds.toFixed(0)} s)`)
      onModel(m)
      if (!prompt.trim()) setPrompt(result.promptUsed)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      onModel(await modelFromGlb(await file.arrayBuffer(), `file ${file.name}`))
    } catch (e) {
      setError(`Couldn't read ${file.name}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const download = () => {
    if (!model) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([model.glb], { type: 'model/gltf-binary' }))
    a.download = 'crochet-model.glb'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  return (
    <div className="stage model">
      <section className="controls">
        <h2>Make a 3D model from your drawing</h2>
        {sketch ? (
          <img className="sketch-thumb" src={sketch} alt="Your cleaned-up drawing" />
        ) : (
          <p className="muted">Upload a drawing in step 1 first, or load a .glb file below.</p>
        )}
        <label className="col">
          What is it?
          <input type="text" value={prompt} placeholder="a round plush bear" onChange={(e) => setPrompt(e.target.value)} />
          <span className="hint">A few words. Leave empty and the AI will guess from the drawing.</span>
        </label>
        <label className="col">
          Follow my drawing: {confidence.toFixed(2)}
          <input type="range" min={0} max={1} step={0.05} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} />
          <span className="hint">Higher sticks closer to your lines; lower lets the description take over.</span>
        </label>
        <label className="row">
          Seed
          <input type="number" value={seed} min={0} onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
          <button type="button" onClick={() => setSeed(Math.floor(Math.random() * 1e6))}>Shuffle</button>
        </label>
        <div className="row">
          <button className="primary" disabled={!sketch || busy} onClick={onGenerate}>
            {busy ? 'Generating…' : 'Generate 3D model'}
          </button>
          {busy && <button onClick={() => abort.current?.abort()}>Cancel</button>}
        </div>
        {busy && (
          <p className="progress" role="status">
            {progress ?? 'Working…'} ({elapsed} s)
          </p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <p className="muted small">
          Uses the free <a href="https://huggingface.co/spaces/VAST-AI/TripoSG-scribble" target="_blank" rel="noreferrer">TripoSG-scribble</a> demo
          on Hugging Face. It usually takes 10–30 s. Without an account you only get a few runs a day.
        </p>
        <details>
          <summary className="small">Hugging Face token (optional, for more free runs)</summary>
          <label className="col">
            <input type="password" value={token} placeholder="hf_…" autoComplete="off" onChange={(e) => saveToken(e.target.value)} />
            <span className="hint">
              Make a free account, then create a "Read" token at huggingface.co/settings/tokens. It's kept in this
              browser only and sent only to Hugging Face.
            </span>
          </label>
        </details>

        <h2>Or load a 3D file</h2>
        <input type="file" accept=".glb,model/gltf-binary" onChange={(e) => onFile(e.target.files?.[0])} />

        {model && (
          <div className="model-info">
            <p>
              <strong>Model:</strong> {model.source}
              <br />
              {model.quality.triangles.toLocaleString()} triangles ·{' '}
              {model.quality.watertight ? 'closed surface ✓' : `${model.quality.openEdges} open edges (holes)`}
            </p>
            {model.floatersRemoved > 0 && (
              <label className="row">
                <input
                  type="checkbox"
                  checked={model.mesh === model.cleanMesh}
                  onChange={(e) => onModel(withFloaters(model, !e.target.checked))}
                />
                Remove {model.floatersRemoved} small floating {model.floatersRemoved === 1 ? 'bit' : 'bits'} (not attached to the model)
              </label>
            )}
            <button onClick={download}>Save .glb</button>
          </div>
        )}
      </section>
      <section className="view">
        <ModelViewer mesh={model?.mesh} />
      </section>
    </div>
  )
}
