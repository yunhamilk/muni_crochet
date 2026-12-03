import { useMemo, useState } from 'react'
import { ModelViewer } from './ModelViewer'
import { PieceShapeControls } from './PieceShapeControls'
import type { Pieces } from './usePieces'
import { UP_AXES, type Placement, type UpAxis } from '../lib/meshPrep'
import type { PartsPattern, PieceShape } from '../lib/partPattern'
import { assemble, type Affine } from '../lib/pose'
import type { Gauge } from '../lib/pieces'
import type { MeshData } from '../lib/slice'

interface Props {
  mesh: MeshData | null
  placement: Placement
  onPlacement: (p: Placement) => void
  gauge: Gauge
  onGauge: (g: Gauge) => void
  tidy: boolean
  onTidy: (t: boolean) => void
  pattern: PartsPattern | null
  pieces: Pieces
  /** Every piece cut out on its own, and where each one ends up after the user's changes. */
  shapes: PieceShape[] | null
  poses: Affine[] | null
}

const AXIS_LABEL: Record<UpAxis, string> = {
  '+Y': 'as made (+Y)',
  '-Y': 'upside down (−Y)',
  '+X': '+X',
  '-X': '−X',
  '+Z': 'front (+Z)',
  '-Z': 'back (−Z)',
}

/** One color per piece; the main body is always the first. */
export const PIECE_COLORS = ['#e8a0b4', '#6fa8dc', '#93c47d', '#f6b26b', '#b4a7d6', '#76d7c4', '#e06666', '#ffd966', '#a2c4c9', '#d5a6bd', '#8e7cc3', '#c27ba0']
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

/** Stand the model up, choose its size and the stitch size, and check the pieces. */
export function ReviewStage({ mesh, placement, onPlacement, gauge, onGauge, tidy, onTidy, pattern, pieces, shapes, poses }: Props) {
  const { grouping, selected } = pieces
  // The selected part (part ids: 0 = body, then one per cut).
  const selectedPart = selected === null ? null : selected + 1
  // Show only the selected piece, on its own.
  const [alone, setAlone] = useState(false)
  const showAlone = alone && selectedPart !== null

  // The pieces put together where the user moved them.
  const assembly = useMemo(() => {
    if (!shapes || !poses) return null
    return assemble(shapes, poses, showAlone ? (i) => i === selectedPart : undefined)
  }, [shapes, poses, showAlone, selectedPart])

  // Color every triangle by its piece. With a piece selected, the others fade.
  const faceColors = useMemo(() => {
    if (!grouping || !assembly) return null
    const colors = grouping.parts.map((p) => {
      const c = rgb(PIECE_COLORS[p.id % PIECE_COLORS.length])
      return selectedPart !== null && p.id !== selectedPart ? c.map((x) => 0.55 * x + 0.4) : c
    })
    const out = new Float32Array(assembly.facePiece.length * 3)
    assembly.facePiece.forEach((p, t) => out.set(colors[p], t * 3))
    return out
  }, [grouping, assembly, selectedPart])

  if (!mesh) return <p className="placeholder">Make or load a 3D model in step 2 first.</p>
  const set = (p: Partial<Placement>) => onPlacement({ ...placement, ...p })
  const num = (v: string, fallback: number) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback)
  const rounds = pattern?.pieces.reduce((n, p) => n + p.counts.length, 0) ?? 0

  const clickFace = (face: number) => {
    if (!grouping || !assembly || !pieces.partModel) return
    const part = assembly.facePiece[face]
    const source = assembly.faceSource[face]
    // Clicking the body makes a new piece there (unless it's a filled-in hole).
    if (part === 0 && source >= 0 && selectedPart !== 0) pieces.addAt(pieces.partModel.mesh.index![source * 3])
    else pieces.select(part === selectedPart ? null : part - 1)
  }
  const nameOf = (part: number) => pattern?.partNames[part] ?? (part === 0 ? 'Body' : 'Piece')
  // The selected piece's pattern, to show how changes affect it.
  const selectedPiece = selectedPart === null || !pattern ? null
    : pattern.pieces[pattern.pieceParts.findIndex((ps) => ps.includes(selectedPart))] ?? null

  return (
    <div className="stage review">
      <section className="controls">
        <h2>Stand it up</h2>
        <p className="muted">The body is worked from the bottom up, so the model must stand upright on the grid.</p>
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

        <h2>Pieces</h2>
        {pieces.finding ? (
          <p className="progress">Finding the pieces…</p>
        ) : grouping && (
          <>
            <p className="hint">
              Each color is a piece you crochet separately and sew on. They're cut where the shape creases in (the base
              of an ear, a neck). <strong>Click the body</strong> to make the part you clicked its own piece.{' '}
              <strong>Click a piece</strong> (or the body in this list) to change its shape.
            </p>
            <ul className="piece-list">
              {grouping.parts.filter((p) => p.area > 0).map((p) => (
                <li key={p.id} className={p.id === selectedPart ? 'selected' : ''}>
                  <button className="piece-pick" onClick={() => pieces.select(p.id === selectedPart ? null : p.id - 1)}>
                    <span className="swatch" style={{ background: PIECE_COLORS[p.id % PIECE_COLORS.length] }} />
                    {nameOf(p.id)}
                    {p.id > 0 && <span className="muted small"> on the {nameOf(p.parent).toLowerCase()}</span>}
                  </button>
                </li>
              ))}
            </ul>
            {selectedPart !== null && selectedPart > 0 && (
              <div className="piece-actions">
                <span className="small muted">Where it's cut off:</span>
                <button onClick={() => pieces.resize(-1)} title="Cut at the next crease nearer the tip">Smaller</button>
                <button onClick={() => pieces.resize(1)} title="Cut at the next crease farther out">Bigger</button>
                <button onClick={pieces.remove}>Join back on</button>
              </div>
            )}
            {pieces.message && <p className="hint">{pieces.message}</p>}
            {selectedPart !== null && (
              <PieceShapeControls
                name={nameOf(selectedPart)}
                isBody={selectedPart === 0}
                edit={pieces.edit}
                onEdit={pieces.setEdit}
                moveRange={placement.heightCm / 2}
                alone={alone}
                onAlone={setAlone}
                piece={selectedPiece}
              />
            )}
            {!pieces.isSuggested && <button className="small" onClick={pieces.reset}>Use the suggested pieces again</button>}
          </>
        )}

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
            <strong>{pattern.pieces.length}</strong> piece{pattern.pieces.length === 1 ? '' : 's'} to crochet, <strong>{rounds}</strong> rounds in total.
          </p>
        )}
      </section>
      <section className="view">
        <ModelViewer mesh={assembly?.mesh ?? mesh} fitKey={showAlone ? `alone-${selectedPart}` : mesh}
          floor={!showAlone} faceColors={faceColors} onFaceClick={clickFace} />
      </section>
    </div>
  )
}
