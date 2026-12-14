// One how-to figure, drawn as plain shapes (see figures.ts).
import { useMemo } from 'react'
import { HIGH, paintOrder, WIDE, type Figure } from './figures'

const FILL = { yarn: 'var(--yarn, #c4657f)', old: '#e4e2da', tail: 'var(--yarn, #c4657f)', hook: '#b9c0c4' }

const INK = '#2b2d2f'

/** The end of a crochet hook: a round nose that curls back to a lip, with an open throat that slopes up to the shaft. */
function Head({ x, y, turn, flip }: { x: number; y: number; turn: number; flip: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(1 ${flip ? -1 : 1})`}>
      <path d="M-48 -8.5 L-12 -9.5 C2 -10.5 13 -6 13 4 C13 14 2 19 -8 17 C-15 15.5 -20 11 -22 5.5 C-16 8 -10 7 -10 2.5 C-10 -2.5 -20 -3 -27 1 C-34 5 -40 8.5 -48 8.5" fill={FILL.hook} stroke={INK} strokeWidth="1.9" />
    </g>
  )
}

export function FigureView({ figure: f, left = false, number }: { figure: Figure; left?: boolean; number?: number }) {
  const strokes = useMemo(() => paintOrder(f), [f])
  const flip = (x: number) => (left ? WIDE - x : x)
  return (
    <svg viewBox={`0 0 ${WIDE} ${HIGH}`} className="figure" role="img" aria-label={f.caption}>
      <g transform={left ? `translate(${WIDE} 0) scale(-1 1)` : undefined} fill="none" strokeLinejoin="round">
        {strokes.map((s, i) => s.head ? <Head key={i} {...s.head} /> : (
          <g key={i} strokeLinecap={s.round ? 'round' : 'butt'}>
            <path d={s.d} stroke={s.look === 'old' ? '#8c9094' : INK} strokeWidth={s.w + (s.look === 'old' ? 2.6 : 3.6)} />
            <path d={s.d} stroke={FILL[s.look]} strokeWidth={s.w} />
          </g>
        ))}
        {f.marks?.map((m, i) => <circle key={i} cx={m.x} cy={m.y} r={m.r} stroke="#17566b" strokeWidth="2.5" strokeDasharray="5 5" />)}
        {f.arrows?.map((a, i) => <Arrow key={i} points={a} />)}
      </g>
      {f.labels?.map((l) => <text key={l.text} x={flip(l.x)} y={l.y} textAnchor={!!l.end !== left ? 'end' : 'start'}>{l.text}</text>)}
      {number !== undefined && <text x={left ? WIDE - 14 : 14} y={40} textAnchor={left ? 'end' : 'start'} className="figure-number">{number}</text>}
    </svg>
  )
}

function Arrow({ points }: { points: [number, number][] }) {
  const n = points.length
  const [x, y] = points[n - 1], [px, py] = points[n - 2]
  const a = Math.atan2(y - py, x - px)
  const head = [2.6, -2.6].map((t) => `${(x + 15 * Math.cos(a + t)).toFixed(1)} ${(y + 15 * Math.sin(a + t)).toFixed(1)}`)
  const d = n === 2 ? `M${px} ${py}L${x} ${y}` : `M${points[0].join(' ')}Q${points[1].join(' ')} ${x} ${y}`
  return <path d={`${d}M${head[0]}L${x} ${y}L${head[1]}`} stroke="#17566b" strokeWidth="4.5" strokeLinecap="round" />
}
