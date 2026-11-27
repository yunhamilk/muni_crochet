import { formatPattern } from '../lib/stitches'

/** One crocheted part of the toy (head, body, ear...) and its stitch count per round. */
export interface Piece {
  name: string
  counts: number[]
  /** e.g. "make 2" for ears */
  note?: string
}

export function PatternStage({ pieces }: { pieces: Piece[] }) {
  if (pieces.length === 0) return <p className="placeholder">Make a 3D model first, then the pattern shows up here.</p>
  return (
    <div className="stage pattern">
      {pieces.map((p) => (
        <section key={p.name}>
          <h2>{p.name}{p.note ? ` (${p.note})` : ''}</h2>
          <ol className="rounds">
            {formatPattern(p.counts).map((line) => <li key={line}>{line}</li>)}
          </ol>
          <p className="muted">Stuff firmly, then fasten off.</p>
        </section>
      ))}
    </div>
  )
}
