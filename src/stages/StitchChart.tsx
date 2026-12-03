// A piece cut open along its seam (the back, where each round starts) and
// laid flat, like a paper pattern piece. Round 1 is at the bottom. Each row is
// as wide as that round's ring on the 3D piece, so the outline is the shape
// you'd get cutting it open. Stitches use the usual chart symbols:
// × single crochet, V increase (2 sc in one stitch), Λ decrease (sc 2 together).

import type { ChartRound } from '../lib/chart'

interface Props {
  chart: ChartRound[]
  /** Round height in cm (row spacing in the picture). */
  rowHeight: number
  /** Width the picture may use, in pixels. */
  maxWidth?: number
}

const INC = '#2f8a57'
const DEC = '#c2571a'
const SC = '#8a7d76'

export function StitchChart({ chart, rowHeight, maxWidth = 560 }: Props) {
  const widest = Math.max(...chart.map((r) => r.length), 1)
  const pad = 34 // room for round numbers on the left
  // Pixels per cm: fit the widest round, but keep rows a readable height.
  const scale = Math.min((maxWidth - pad - 8) / widest, 40)
  const rowPx = Math.max(rowHeight * scale, 9)
  const height = chart.length * rowPx + 12
  const cx = pad + (widest * scale) / 2
  const y = (k: number) => height - 6 - (k + 0.5) * rowPx

  // Outline of the flat piece: left edge going up, right edge coming down.
  const left = chart.map((r, k) => `${cx - (r.length * scale) / 2},${y(k)}`)
  const right = chart.map((r, k) => `${cx + (r.length * scale) / 2},${y(k)}`).reverse()
  const outline = [...left, ...right].join(' ')

  return (
    <svg className="stitch-chart" viewBox={`0 0 ${pad + widest * scale + 8} ${height}`}
      style={{ maxWidth: pad + widest * scale + 8 }} role="img"
      aria-label="Flat stitch chart: the piece cut open at the back and laid flat">
      <polygon points={outline} className="chart-outline" />
      {chart.map((r, k) => {
        const w = r.length * scale
        const x0 = cx - w / 2
        const step = w / r.count // one new stitch
        const sym = Math.min(step, rowPx) * 0.38
        const yy = y(k)
        // Walk the ops: each makes 1 stitch (sc, dec) or 2 (inc).
        let slot = 0
        const marks = r.ops.map((op, i) => {
          const made = op === 'inc' ? 2 : 1
          const x = x0 + (slot + made / 2) * step
          slot += made
          if (op === 'sc')
            return step < 5 ? <circle key={i} cx={x} cy={yy} r={1.2} fill={SC} />
              : <path key={i} d={`M${x - sym} ${yy - sym}L${x + sym} ${yy + sym}M${x + sym} ${yy - sym}L${x - sym} ${yy + sym}`} stroke={SC} strokeWidth={1.2} />
          const s = Math.max(sym * 1.4, 3)
          return op === 'inc'
            ? <path key={i} d={`M${x - s} ${yy - s}L${x} ${yy + s}L${x + s} ${yy - s}`} stroke={INC} strokeWidth={2} fill="none" />
            : <path key={i} d={`M${x - s} ${yy + s}L${x} ${yy - s}L${x + s} ${yy + s}`} stroke={DEC} strokeWidth={2} fill="none" />
        })
        return (
          <g key={k} className={`chart-row${r.shaped ? ' shaped' : ''}`}>
            <title>{`Rnd ${k + 1}: ${r.text} (${r.count})`}</title>
            <rect x={x0 - 2} y={yy - rowPx / 2} width={w + 4} height={rowPx} className="chart-row-bg" />
            {marks}
            {(k === 0 || (k + 1) % 5 === 0 || k === chart.length - 1) && (
              <text x={pad - 6} y={yy + 4} textAnchor="end" className="chart-label">{k + 1}</text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
