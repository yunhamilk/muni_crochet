import { useState } from 'react'
import { chartPattern, type ChartRound, type Ring } from '../lib/chart'
import { formatPattern, formatRound } from '../lib/stitches'
import { StitchChart } from './StitchChart'

/** One crocheted part of the toy (head, body, ear...) and its stitch count per round. */
export interface Piece {
  name: string
  counts: number[]
  /** e.g. "make 2" for ears */
  note?: string
  /** Left open to stuff and sew on, so it isn't closed off. */
  open?: boolean
  /** Where it's sewn on, and whether it's a flat piece (the simple style only). */
  sew?: string
  flat?: boolean
  /** Every round's stitches from the seam (where the incs and decs go). */
  chart?: ChartRound[]
  /** Every round's ring on the 3D piece, for Follow Along. */
  rings?: (Ring | null)[]
}

export function PatternStage({ pieces, rowHeight }: { pieces: Piece[]; rowHeight: number }) {
  if (pieces.length === 0) return <p className="placeholder">Make a 3D model first, then the pattern shows up here.</p>
  const shaped = pieces.some((p) => p.chart?.some((r) => r.shaped))
  const tall = pieces.some((p) => p.chart?.some((r) => r.tall))
  const short = pieces.some((p) => p.chart?.some((r) => r.shortRows))
  const openings = pieces.some((p) => p.chart?.some((r) => r.ops.includes('ch')))
  return (
    <div className="stage pattern">
      <section className="pattern-intro">
        <p className="small">
          Every round starts at the <strong>back</strong> of the piece: keep a stitch marker in the first stitch.
          {shaped && <> Rounds marked <span className="shaped-tag">shaped</span> put their increases or decreases where the piece bulges, so follow them stitch by stitch.</>}
          {' '}Right-handed: work counterclockwise (looking at the outside).
          {tall && <> Where one side of a piece is longer than the other, rounds use taller stitches there: <strong>hdc</strong> (half double crochet, about 1½ sc tall) and <strong>dc</strong> (double crochet, about 2 sc tall).</>}
          {short && <> <strong>[2 short rows over the next N st]</strong> means: sc across those N stitches, turn, ch 1, sc back, turn, ch 1; then work the round over them as written.</>}
          {openings && <> <strong>ch N (skip N)</strong> leaves an opening where another piece is sewn on: chain N and skip that many stitches; next round, work into the chains.</>}
        </p>
      </section>
      {pieces.map((p) => <PieceSection key={p.name} piece={p} rowHeight={rowHeight} />)}
    </div>
  )
}

function PieceSection({ piece: p, rowHeight }: { piece: Piece; rowHeight: number }) {
  const [showChart, setShowChart] = useState(false)
  const rounds = p.chart ? chartPattern(p.chart).map((r) => ({ line: formatRound(r), shaped: p.chart![r.from - 1].shaped, notes: p.chart![r.from - 1].notes ?? [] }))
    : formatPattern(p.counts).map((line) => ({ line, shaped: false, notes: [] as string[] }))
  return (
    <section>
      <h2>{p.name}{p.note ? ` (${p.note})` : ''}</h2>
      <ol className="rounds">
        {rounds.map(({ line, shaped, notes }) => (
          <li key={line}>{line}{shaped && <span className="shaped-tag">shaped</span>}
            {notes.map((n) => <div key={n} className="round-note-inline">{n}</div>)}
          </li>
        ))}
      </ol>
      <p className="muted">{p.sew ? `Fasten off, leaving a long tail for sewing. ${p.name === 'Hat' ? "Don't stuff it: the head fills it." : p.flat || Math.max(...p.counts) <= 6 ? "Don't stuff it." : 'Stuff it.'} ${p.sew}` : p.open ? 'Fasten off, leaving a long tail for sewing. Stuff, then sew on.' : 'Stuff firmly, close the last stitches and fasten off.'}</p>
      {p.chart && (
        <>
          <button className="small" onClick={() => setShowChart(!showChart)}>{showChart ? 'Hide' : 'Show'} the flat chart</button>
          {showChart && (
            <figure className="chart-figure">
              <StitchChart chart={p.chart} rowHeight={rowHeight} />
              <figcaption className="hint">
                The piece cut open at the back and laid flat. Round 1 is at the bottom; each row is as wide as that round.
                {' '}<span style={{ color: '#8a7d76' }}>× sc</span> · <span style={{ color: '#2f8a57' }}>V inc</span> · <span style={{ color: '#c2571a' }}>Λ dec</span>.
                {' '}Hover a row to read it.
              </figcaption>
            </figure>
          )}
        </>
      )}
    </section>
  )
}
