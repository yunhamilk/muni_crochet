import { ModelViewer } from './ModelViewer'
import { UP_AXES, type Placement, type UpAxis } from '../lib/meshPrep'
import type { Gauge, PatternResult } from '../lib/pieces'
import type { MeshData } from '../lib/slice'

interface Props {
  mesh: MeshData | null
  placement: Placement
  onPlacement: (p: Placement) => void
  gauge: Gauge
  onGauge: (g: Gauge) => void
  tidy: boolean
  onTidy: (t: boolean) => void
  pattern: PatternResult | null
}

const AXIS_LABEL: Record<UpAxis, string> = {
  '+Y': 'as made (+Y)',
  '-Y': 'upside down (−Y)',
  '+X': '+X',
  '-X': '−X',
  '+Z': 'front (+Z)',
  '-Z': 'back (−Z)',
}

/** Stand the model up the right way, choose its size and the stitch size. */
export function ReviewStage({ mesh, placement, onPlacement, gauge, onGauge, tidy, onTidy, pattern }: Props) {
  if (!mesh) return <p className="placeholder">Make or load a 3D model in step 2 first.</p>
  const set = (p: Partial<Placement>) => onPlacement({ ...placement, ...p })
  const num = (v: string, fallback: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback)
  const rounds = pattern?.pieces.reduce((n, p) => n + p.counts.length, 0) ?? 0

  return (
    <div className="stage review">
      <section className="controls">
        <h2>Stand it up</h2>
        <p className="muted">The pattern is worked in rounds from bottom to top, so the model must stand upright on the grid.</p>
        <label className="row">
          Which way is up?
          <select value={placement.up} onChange={(e) => set({ up: e.target.value as UpAxis })}>
            {UP_AXES.map((a) => <option key={a} value={a}>{AXIS_LABEL[a]}</option>)}
          </select>
        </label>
        <label className="col">
          Tilt forward/back: {placement.tiltX}°
          <input type="range" min={-45} max={45} value={placement.tiltX} onChange={(e) => set({ tiltX: Number(e.target.value) })} />
        </label>
        <label className="col">
          Tilt left/right: {placement.tiltZ}°
          <input type="range" min={-45} max={45} value={placement.tiltZ} onChange={(e) => set({ tiltZ: Number(e.target.value) })} />
        </label>

        <h2>Size</h2>
        <label className="row">
          Finished height
          <input type="number" min={2} max={60} step={0.5} value={placement.heightCm}
            onChange={(e) => set({ heightCm: num(e.target.value, placement.heightCm) })} /> cm
        </label>
        <label className="row">
          Stitch width
          <input type="number" min={0.2} max={2} step={0.05} value={gauge.stitchWidth}
            onChange={(e) => onGauge({ ...gauge, stitchWidth: num(e.target.value, gauge.stitchWidth) })} /> cm
        </label>
        <label className="row">
          Round height
          <input type="number" min={0.2} max={2} step={0.05} value={gauge.rowHeight}
            onChange={(e) => onGauge({ ...gauge, rowHeight: num(e.target.value, gauge.rowHeight) })} /> cm
        </label>
        <p className="hint">Measure a swatch of single crochet with your yarn and hook. Typical worsted yarn with a 3.5 mm hook: about 0.5 × 0.45 cm.</p>
        <label className="row">
          <input type="checkbox" checked={tidy} onChange={(e) => onTidy(e.target.checked)} />
          Tidy counts to multiples of 6 (like most published patterns)
        </label>

        {pattern && (
          <p>
            <strong>{pattern.pieces.length}</strong> piece{pattern.pieces.length === 1 ? '' : 's'}, <strong>{rounds}</strong> rounds in total.
            {pattern.maxLoops > 1 && <> The model splits into {pattern.maxLoops} parts at some heights, so it is made of several pieces.</>}
          </p>
        )}
      </section>
      <section className="view">
        <ModelViewer mesh={mesh} floor />
      </section>
    </div>
  )
}
