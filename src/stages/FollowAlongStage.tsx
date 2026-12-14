// Follow Along: crochet a piece round by round.
//
// Left: what to do in this round ("Rnd 3: (sc, inc) x6 (18)"), broken into
// steps, with an animated picture of each stitch it uses.
// Right: the piece in 3D, every stitch drawn in yarn. Rounds already done are grey, the
// current round is highlighted, and rounds still to come are hidden. "Play"
// builds it stitch by stitch up to a round you choose.

import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Color, DoubleSide, InstancedMesh, Matrix4 } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { chartPattern, chartRounds, type Op, type Tall } from '../lib/chart'
import { layoutStitches, stepRuns, stuff, type Layout, type Run, type Stitch } from '../lib/followAlong'
import type { Gauge } from '../lib/pieces'
import { formatRound } from '../lib/stitches'
import type { Piece } from './PatternStage'
import { guidesFor, StitchGuide, type GuideKind } from './StitchGuide'
import { plyTexture, STITCH_HEIGHT, STITCH_SHAPES, stitchGeometry, TOP_Y, type StitchShape } from './yarnStitches'

/** The standard amigurumi ball (up to 36, six plain rounds, back down) to try Follow Along without making a model. */
const SAMPLE_COUNTS = [6, 12, 18, 24, 30, 36, 36, 36, 36, 36, 36, 36, 30, 24, 18, 12, 6]

/** How far along: the current round, and how many of its steps are done (null = show the whole round). */
interface Progress {
  round: number
  step: number | null
}

/** Which guide explains a step. */
function guideOf(r: { op: Op; tall: Tall; shortRow?: unknown }): GuideKind {
  if (r.shortRow) return 'short'
  if (r.op === 'ch') return 'ch'
  if (r.op === 'inc' || r.op === 'dec') return r.op
  return r.tall
}

/** What a run of steps says, e.g. "4 hdc", "hdc inc", "ch 6", "short row 1: 8 sc, turn". */
function runText(r: Run, last: boolean): string {
  if (r.shortRow) return `short row ${r.shortRow.pass + 1}: ${r.count} sc, turn${last ? '' : ', ch 1'}`
  if (r.op === 'ch') return `ch ${r.count}, skip ${r.count}`
  if (r.op === 'sc') return `${r.count} ${r.label}`
  return `${r.count > 1 ? `${r.count} ` : ''}${r.label}`
}

const GUIDE_NAMES: Record<GuideKind, string> = { magic: 'Magic ring', sc: 'sc', hdc: 'hdc', dc: 'dc', inc: 'inc', dec: 'dec', ch: 'Opening (ch)', short: 'Short rows', fasten: 'Fasten off' }

export function FollowAlongStage({ pieces, gauge }: { pieces: Piece[]; gauge: Gauge }) {
  const [useSample, setUseSample] = useState(false)
  const sample = useMemo<Piece>(() => ({ name: 'Sample ball', counts: SAMPLE_COUNTS, chart: chartRounds(SAMPLE_COUNTS, [], gauge.stitchWidth, gauge.rowHeight) }), [gauge])
  const list = pieces.length > 0 && !useSample ? pieces : useSample ? [sample] : []
  const [pick, setPick] = useState(0)
  const piece = list[Math.min(pick, list.length - 1)]

  if (!piece) {
    return (
      <div className="placeholder">
        <p>Make a model and pattern first (steps 1–4), then follow it here round by round.</p>
        <button className="primary" onClick={() => setUseSample(true)}>Try it with a sample ball</button>
      </div>
    )
  }
  return (
    <FollowPiece key={`${piece.name}|${piece.counts.join(',')}`} piece={piece} gauge={gauge}
      picker={list.length > 1 || useSample ? (
        <div className="row">
          {list.length > 1 && (
            <label className="row">Piece{' '}
              <select value={pick} onChange={(e) => setPick(Number(e.target.value))}>
                {list.map((p, i) => <option key={p.name} value={i}>{p.name}{p.note ? ` (${p.note.split(';')[0]})` : ''}</option>)}
              </select>
            </label>
          )}
          {useSample && pieces.length > 0 && <button className="small" onClick={() => setUseSample(false)}>Back to my pattern</button>}
        </div>
      ) : null} />
  )
}

function FollowPiece({ piece, gauge, picker }: { piece: Piece; gauge: Gauge; picker: React.ReactNode }) {
  const chart = useMemo(() => piece.chart ?? chartRounds(piece.counts, [], gauge.stitchWidth, gauge.rowHeight), [piece, gauge])
  const layout = useMemo(() => layoutStitches(chart, piece.rings ?? [], gauge.stitchWidth, gauge.rowHeight), [chart, piece.rings, gauge])
  const total = chart.length
  const [progress, setProgress] = useState<Progress>({ round: 0, step: null })
  const [playing, setPlaying] = useState(false)
  const [target, setTarget] = useState(Math.min(total, 3))
  const [speed, setSpeed] = useState(6) // steps per second
  // How firmly it's stuffed (0–100). The simulation lags a little behind the slider so dragging stays smooth.
  const [stuffing, setStuffing] = useState(0)
  const stuffingNow = useDeferredValue(stuffing)
  const stuffed = useMemo(() => stuff(layout, stuffingNow / 100, gauge.rowHeight, piece.open), [layout, stuffingNow, gauge.rowHeight, piece.open])

  const { round } = progress
  const steps = layout.rounds[round]
  const isLast = round === total - 1

  // Playing: one step at a time, on to the next round until the target round is done.
  useEffect(() => {
    if (!playing) return
    const t = setTimeout(() => {
      setProgress((p) => {
        const n = layout.rounds[p.round].length
        const step = (p.step ?? 0) + 1
        if (step < n) return { round: p.round, step }
        if (p.round + 1 < Math.min(target, total)) return { round: p.round + 1, step: 0 }
        setPlaying(false)
        return { round: p.round, step: null }
      })
    }, 1000 / speed)
    return () => clearTimeout(t)
  }, [playing, progress, speed, target, total, layout])

  const go = (r: number) => {
    const to = Math.max(0, Math.min(total - 1, r))
    setPlaying(false)
    setProgress({ round: to, step: null })
    // "Play up to round N" never points behind where you are.
    setTarget((t) => Math.max(t, to + 1))
  }
  const play = () => {
    if (playing) return setPlaying(false)
    // Starting past the target: replay just this round.
    if (target - 1 < round) setTarget(round + 1)
    setProgress((p) => ({ round: p.round, step: 0 }))
    setPlaying(true)
  }

  // Stitches made so far in this round (all of them when not playing).
  const madeInRound = progress.step === null ? steps.length : progress.step + 1
  const activeStep = progress.step
  const runs = stepRuns(steps)
  // The written line for this round (merged "Rnd 7-9" lines are split back into one round each).
  const line = useMemo(() => {
    const r = chartPattern(chart).find((x) => x.from <= round + 1 && round + 1 <= x.to)!
    return formatRound({ ...r, from: round + 1, to: round + 1 })
  }, [chart, round])
  const guides = guidesFor(steps.map(guideOf), round, isLast)
  // The guide picked for this round (back to the first one on a new round).
  const [picked, setPicked] = useState({ round: 0, i: 0 })
  const guide = picked.round === round ? picked.i : 0
  const setGuide = (i: number) => setPicked({ round, i })
  // During play, show the guide for the stitch being made.
  const shownGuide = activeStep !== null && playing ? Math.max(0, guides.indexOf(guideOf(steps[activeStep]))) : Math.min(guide, guides.length - 1)
  const notes = chart[round].notes ?? []

  return (
    <div className="stage follow">
      <section className="follow-left">
        {picker}
        <div className="round-head">
          <span className="round-num">Round {round + 1} <span className="muted">of {total}</span></span>
          <span className="muted">{chart[round].count} stitches at the end</span>
        </div>
        <p className="round-line">{line}</p>
        {notes.map((n) => <p key={n} className="round-note">{n}</p>)}
        {chart[round].shaped && <p className="hint">This round puts its increases or decreases where the piece bulges, so follow the steps in order.</p>}
        {chart[round].tall && <p className="hint">Taller stitches (hdc, dc) go where the rows sit farther apart, so this side of the piece grows more.</p>}

        <h3>Step by step <span className="hint">(from the stitch marker at the back)</span></h3>
        <ol className="step-runs">
          {runs.map((r, i) => {
            const on = activeStep !== null && activeStep >= r.first && activeStep <= r.last
            const done = activeStep !== null && activeStep > r.last
            return (
              <li key={i} className={`${on ? 'on' : done ? 'done' : ''}${r.shortRow ? ' short' : r.op === 'ch' ? ' chain' : r.tall !== 'sc' ? ' tall' : ''}`}
                onClick={() => setGuide(Math.max(0, guides.indexOf(guideOf(r))))}>
                <strong>{runText(r, !!r.shortRow && r.shortRow.pass === r.shortRow.passes - 1)}</strong>
                {on && r.count > 1 && <span className="hint"> ({activeStep! - r.first + 1}/{r.count})</span>}
              </li>
            )
          })}
        </ol>
        <p className="hint">
          {round === 0 ? 'Work these into a magic ring.' : `Work these into the ${chart[round - 1].count} stitches of round ${round}.`}
          {' '}Click a step to see how to make it.
        </p>

        <div className="guide-tabs">
          {guides.map((g, i) => (
            <button key={g} className={`small${i === shownGuide ? ' active' : ''}`} onClick={() => setGuide(i)}>
              {GUIDE_NAMES[g]}
            </button>
          ))}
        </div>
        {/* A new guide starts at its first picture. */}
        <StitchGuide key={guides[shownGuide]} kind={guides[shownGuide]} compact={playing} />

        {isLast && <p className="muted">{piece.open ? 'Last round! Fasten off, leaving a long tail for sewing. Stuff, then sew on.' : 'Last round! Stuff firmly, close the last stitches and fasten off.'}</p>}
      </section>

      <section className="follow-right">
        <div className="view">
          <StitchView layout={stuffed} fit={layout} round={round} madeInRound={madeInRound} gauge={gauge} />
        </div>
        <div className="follow-controls">
          <div className="row">
            <button onClick={() => go(round - 1)} disabled={round === 0}>‹ Previous row</button>
            <button className="primary" onClick={() => go(round + 1)} disabled={isLast}>Next row ›</button>
            <button className="small" onClick={() => go(0)} disabled={round === 0}>Start over</button>
          </div>
          <div className="row">
            <button className="primary" onClick={play}>{playing ? '❚❚ Pause' : '▶ Play the crocheting'}</button>
            <label className="row">from round {round + 1} up to round
              <input type="number" min={round + 1} max={total} value={target}
                onChange={(e) => setTarget(Math.max(1, Math.min(total, Math.round(Number(e.target.value)) || 1)))} />
            </label>
          </div>
          <label className="row small">Speed
            <input type="range" min={1} max={30} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
            {speed} stitches/second
          </label>
          <label className="row small" title="Unstuffed, a piece is only as round as its stitches make it. Stuffing pushes it out.">Stuffing
            <input type="range" min={0} max={100} value={stuffing} onChange={(e) => setStuffing(Number(e.target.value))} />
            {stuffing === 0 ? 'none (as it comes off the hook)' : stuffing < 40 ? 'light' : stuffing < 75 ? 'medium' : 'firm'}
          </label>
          <p className="hint">
            <span className="key done-key" /> done · <span className="key now-key" /> this round · rounds still to come are hidden. Drag to turn the piece.
          </p>
        </div>
      </section>
    </div>
  )
}

const DONE = new Color('#cdc4be')
const NOW = new Color('#c76b86')
const LATEST = new Color('#5a1f33')

/** Every stitch drawn in yarn. */
function StitchView({ layout, fit, round, madeInRound, gauge }: { layout: Layout; fit: Layout; round: number; madeInRound: number; gauge: Gauge }) {
  const { stitches, roundStart, rounds } = layout
  const doneCount = roundStart[round]
  // The stitches made so far in this round, step by step (short-row stitches
  // are stored after the round's own, so it isn't one stretch of numbers).
  const steps = rounds[round]
  const nowMade = useMemo(() => steps.slice(0, madeInRound).flatMap((s) => s.made), [steps, madeInRound])
  const latest = madeInRound < steps.length ? steps[madeInRound - 1]?.made ?? [] : []
  const out = useMemo(() => outwardSign(stitches, layout.center), [stitches, layout.center])
  // The middle of the magic ring, where round 1's stitches start.
  const hub = useMemo(() => {
    const first = stitches.slice(0, roundStart[1] ?? stitches.length)
    return [0, 1, 2].map((j) => first.reduce((a, s) => a + s.pos[j], 0) / Math.max(1, first.length))
  }, [stitches, roundStart])
  return (
    <Canvas camera={{ fov: 40 }}>
      <hemisphereLight args={['#fffaf5', '#d9c9c0', 0.9]} />
      <directionalLight position={[3, 4, 5]} intensity={1.3} />
      <directionalLight position={[-4, -2, -3]} intensity={0.35} />
      <Fit layout={fit} />
      <Yarn stitches={stitches} ids={doneIds(doneCount)} color={DONE} gauge={gauge} out={out} hub={hub} />
      <Yarn stitches={stitches} ids={nowMade} color={NOW} gauge={gauge} out={out} hub={hub} highlight={latest} />
    </Canvas>
  )
}

/** Point the camera at the whole piece (once per piece, so it doesn't jump while it grows). */
function Fit({ layout }: { layout: Layout }) {
  const camera = useThree((s) => s.camera)
  const controls = useRef<OrbitControlsImpl>(null)
  useLayoutEffect(() => {
    const [x, y, z] = layout.center
    const d = layout.radius / Math.tan((20 * Math.PI) / 180) * 0.8
    camera.position.set(x + d * 0.35, y + d * 0.45, z + d * 0.82)
    camera.near = d / 100
    camera.far = d * 10
    camera.updateProjectionMatrix()
    controls.current?.target.set(x, y, z)
    controls.current?.update()
  }, [layout, camera])
  return <OrbitControls ref={controls} makeDefault />
}

const basis = new Matrix4()

/** 0, 1, ... n-1 (the stitches of every round before this one), kept so it's the same list each time. */
const doneLists = new Map<number, number[]>()
export function doneIds(n: number): number[] {
  let l = doneLists.get(n)
  if (!l) {
    if (doneLists.size > 200) doneLists.clear()
    doneLists.set(n, (l = Array.from({ length: n }, (_, i) => i)))
  }
  return l
}

/**
 * Which way is out of the fabric: tangent × growth, or the opposite way
 * (+1 or -1), by a vote of the stitches against the middle of the piece.
 */
export function outwardSign(stitches: Stitch[], center: number[]): number {
  let votes = 0
  for (const s of stitches) {
    const [t, g, p] = [s.tangent, s.growth, s.pos]
    const n = [t[1] * g[2] - t[2] * g[1], t[2] * g[0] - t[0] * g[2], t[0] * g[1] - t[1] * g[0]]
    votes += Math.sign(n[0] * (p[0] - center[0]) + n[1] * (p[1] - center[1]) + n[2] * (p[2] - center[2]))
  }
  return votes < 0 ? -1 : 1
}

/** Which yarn shape a stitch gets: a chain (worked into nothing, over an opening), or by its height. */
function shapeOf(s: Stitch): StitchShape {
  if (s.round > 0 && s.parents.length === 0) return 'ch'
  return s.height >= 1.75 ? 'dc' : s.height >= 1.25 ? 'hdc' : 'sc'
}

/** The stitches in `ids`, each drawn as its yarn shape (one batch per kind of stitch). */
export function Yarn(props: { stitches: Stitch[]; ids: number[]; color: Color; gauge: Gauge; out: number; hub: number[]; highlight?: number[]; latest?: Color; low?: boolean }) {
  const byShape = useMemo(() => {
    const m = new Map<StitchShape, number[]>(STITCH_SHAPES.map((k) => [k, []]))
    for (const i of props.ids) m.get(shapeOf(props.stitches[i]))!.push(i)
    return m
  }, [props.ids, props.stitches])
  return <>{STITCH_SHAPES.map((k) => <YarnBatch key={k} shape={k} {...props} ids={byShape.get(k)!} />)}</>
}

const NO_IDS: number[] = []

function YarnBatch({ shape, stitches, ids, color, gauge, out, hub, highlight = NO_IDS, latest = LATEST, low = false }: {
  shape: StitchShape; stitches: Stitch[]; ids: number[]; color: Color; gauge: Gauge; out: number; hub: number[]; highlight?: number[]; latest?: Color; low?: boolean
}) {
  const ref = useRef<InstancedMesh>(null)
  const max = stitches.length
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const hi = new Set(highlight)
    // Make the color list now, so the material is built with per-stitch colors even while empty.
    if (!mesh.instanceColor) mesh.setColorAt(0, color)
    let n = 0
    for (const i of ids) {
      const s = stitches[i]
      const t = s.tangent, g = s.growth
      // Out of the fabric: tangent × growth, made one long and turned outward.
      let nx = t[1] * g[2] - t[2] * g[1], ny = t[2] * g[0] - t[0] * g[2], nz = t[0] * g[1] - t[1] * g[0]
      const nl = Math.hypot(nx, ny, nz) || 1
      nx /= nl; ny /= nl; nz /= nl
      // Turning it outward flips the tangent too, so the shape isn't turned inside out.
      const grow = hi.has(i) ? 1.2 : 1
      const sx = Math.min(s.width, gauge.stitchWidth * 1.6) * grow * out
      const sz = gauge.stitchWidth * grow * out
      // Up the stitch: from the top of the stitch(es) it's worked into (or
      // the middle of the magic ring) to its own top, so the legs always
      // reach the round below and the fabric stays joined, leaning or
      // stretching where it has to. A chain over an opening stands on its own.
      const below = shape === 'ch' ? null : s.parents.length ? s.parents.map((q) => stitches[q].pos) : [hub]
      let ux: number, uy: number, uz: number, ox: number, oy: number, oz: number
      if (below) {
        const bx = below.reduce((a, q) => a + q[0], 0) / below.length
        const by = below.reduce((a, q) => a + q[1], 0) / below.length
        const bz = below.reduce((a, q) => a + q[2], 0) / below.length
        // In the shape, the top loop is at y = TOP_Y and the legs end LEG_END below the top.
        const span = STITCH_HEIGHT[shape]
        ux = ((s.pos[0] - bx) / span) * grow
        uy = ((s.pos[1] - by) / span) * grow
        uz = ((s.pos[2] - bz) / span) * grow
        ox = s.pos[0] - ux * TOP_Y; oy = s.pos[1] - uy * TOP_Y; oz = s.pos[2] - uz * TOP_Y
      } else {
        ux = g[0] * gauge.rowHeight * grow; uy = g[1] * gauge.rowHeight * grow; uz = g[2] * gauge.rowHeight * grow
        ox = s.pos[0]; oy = s.pos[1]; oz = s.pos[2]
      }
      basis.set(
        t[0] * sx, ux, nx * sz, ox,
        t[1] * sx, uy, ny * sz, oy,
        t[2] * sx, uz, nz * sz, oz,
        0, 0, 0, 1,
      )
      mesh.setMatrixAt(n, basis)
      mesh.setColorAt(n, hi.has(i) ? latest : color)
      n++
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [stitches, ids, color, gauge, highlight, out, hub, shape, latest, low])
  const ply = plyTexture()
  return (
    <instancedMesh ref={ref} args={[stitchGeometry(shape, low), undefined, Math.max(1, max)]} frustumCulled={false}>
      <meshStandardMaterial map={ply} bumpMap={ply} bumpScale={1.5} roughness={0.95} side={DoubleSide} />
    </instancedMesh>
  )
}
