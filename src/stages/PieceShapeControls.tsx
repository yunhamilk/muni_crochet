// Sliders to reshape the selected piece: size, length, width, turn and move.

import { isNoEdit, NO_EDIT, type PieceEdit } from '../lib/pose'
import type { PatternPiece } from '../lib/pieces'

interface Props {
  name: string
  isBody: boolean
  edit: PieceEdit
  onEdit: (e: PieceEdit) => void
  /** How far (cm) a piece can be moved each way. */
  moveRange: number
  alone: boolean
  onAlone: (a: boolean) => void
  /** The selected piece's pattern (to see what the changes do). */
  piece: PatternPiece | null
}

const TURNS = [
  { i: 0, label: 'Tip forward / back' },
  { i: 1, label: 'Swivel' },
  { i: 2, label: 'Tip left / right' },
] as const
const MOVES = [
  { i: 0, label: 'Left / right' },
  { i: 1, label: 'Down / up' },
  { i: 2, label: 'Back / front' },
] as const

export function PieceShapeControls({ name, isBody, edit, onEdit, moveRange, alone, onAlone, piece }: Props) {
  const set = (e: Partial<PieceEdit>) => onEdit({ ...edit, ...e })
  const pct = (key: 'size' | 'length' | 'width', label: string, hint: string) => (
    <label className="col">
      <span>
        {label}: {Math.round(edit[key] * 100)}% <span className="muted small">{hint}</span>
      </span>
      <input type="range" min={40} max={250} step={5} value={Math.round(edit[key] * 100)}
        onChange={(e) => set({ [key]: Number(e.target.value) / 100 })} />
    </label>
  )
  const rounds = piece?.counts.length ?? 0
  const widest = piece ? Math.max(...piece.counts) : 0

  return (
    <div className="shape-box">
      <h3>Shape the {name.toLowerCase()}</h3>
      <label className="row small">
        <input type="checkbox" checked={alone} onChange={(e) => onAlone(e.target.checked)} />
        Show it on its own
      </label>

      {pct('size', 'Size', '')}
      {pct('length', 'Length', isBody ? '(taller)' : '(more rounds)')}
      {pct('width', 'Width', '(more stitches per round)')}

      <details>
        <summary>Turn and move</summary>
        <p className="hint">
          These change where it's sewn on, not its stitches.{!isBody && ' It turns around where it joins.'}
          {' '}Pieces sewn onto it go along with it.
        </p>
        {TURNS.map(({ i, label }) => (
          <label key={label} className="col">
            {label}: {edit.turn[i]}°
            <input type="range" min={-90} max={90} value={edit.turn[i]}
              onChange={(e) => set({ turn: edit.turn.map((x, j) => (j === i ? Number(e.target.value) : x)) as PieceEdit['turn'] })} />
          </label>
        ))}
        {MOVES.map(({ i, label }) => (
          <label key={label} className="col">
            {label}: {edit.move[i].toFixed(1)} cm
            <input type="range" min={-moveRange} max={moveRange} step={0.1} value={edit.move[i]}
              onChange={(e) => set({ move: edit.move.map((x, j) => (j === i ? Number(e.target.value) : x)) as PieceEdit['move'] })} />
          </label>
        ))}
      </details>

      {piece && (
        <p className="small">
          <strong>{rounds}</strong> rounds, up to <strong>{widest}</strong> stitches.
          {piece.note?.includes('make 2') && <span className="muted"> Both sides use this pattern; change one and they split into two.</span>}
        </p>
      )}
      <button className="small" disabled={isNoEdit(edit)} onClick={() => onEdit(NO_EDIT)}>Undo shape changes</button>
    </div>
  )
}
