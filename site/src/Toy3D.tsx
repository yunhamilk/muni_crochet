// The 3D view: every counted stitch of every piece, drawn in yarn.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { BufferAttribute, BufferGeometry, Color, DoubleSide, type Group, MeshStandardMaterial, Matrix4, NoToneMapping, OrthographicCamera, Quaternion, ShaderMaterial, Vector3 } from 'three'
import { doneIds, outwardSign, Yarn } from '../../src/stages/FollowAlongStage'
import { faceMesh } from './face'
import type { Gauge, Layout, Making, Ring, Toy } from './toy'

type Vec3 = [number, number, number]

/** The stuffing: a plain surface just inside the stitches, so you can't see through the gaps. */
function Filling({ rings, color, upTo, faint = false }: { rings: Ring[]; color: string; upTo?: number; faint?: boolean }) {
  const geometry = useMemo(() => {
    const shown = rings.slice(0, upTo)
    const n = shown[0].points.length / 3
    const pos: number[] = []
    const index: number[] = []
    const middles = shown.map((r) => [0, 1, 2].map((j) => r.points.reduce((a, v, i) => (i % 3 === j ? a + v : a), 0) / n))
    shown.forEach((r, k) => {
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) pos.push(middles[k][j] + (r.points[i * 3 + j] - middles[k][j]) * 0.95)
    })
    for (let k = 0; k + 1 < shown.length; k++)
      for (let i = 0; i < n; i++) {
        const a = k * n + i, b = k * n + ((i + 1) % n)
        index.push(a, b, a + n, b, b + n, a + n)
      }
    // Close the start, where the magic ring is.
    pos.push(...middles[0])
    for (let i = 0; i < n; i++) index.push(shown.length * n, (i + 1) % n, i)
    // A closed piece's ghost is closed at the far end too.
    if (faint && shown[shown.length - 1].length < shown[shown.length >> 1].length / 2) {
      const from = (shown.length - 1) * n
      pos.push(...middles[shown.length - 1])
      for (let i = 0; i < n; i++) index.push(shown.length * n + 1, from + i, from + ((i + 1) % n))
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  }, [rings, upTo, faint])
  const dark = useMemo(() => new Color(color).multiplyScalar(0.62), [color])
  return <mesh geometry={geometry}>{faint ? <primitive object={GHOST} attach="material" /> : <meshStandardMaterial color={dark} roughness={1} side={DoubleSide} />}</mesh>
}

/** The finished shape still to come: pale, with a thin pencil edge where it turns away from you. */
const GHOST = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  vertexShader: 'varying vec3 n; void main() { n = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec3 n; void main() { float e = smoothstep(0.72, 0.97, 1.0 - abs(normalize(n).z)); gl_FragColor = vec4(mix(vec3(1.0), vec3(0.33, 0.35, 0.36), e), mix(0.26, 0.6, e)); }',
})

/** A finished piece, or one being made (`upTo` rounds, the last one in `now`'s colour). */
function Piece({ layout, rings, color, gauge, low, upTo, now, worked, filled = true, whole = !filled }: {
  layout: Layout; rings: Ring[]; color: string; gauge: Gauge; low?: boolean; upTo?: number; now?: string; /** How many stitches of the last round are there yet. */ worked?: number; /** Draw the stuffing inside this piece. */ filled?: boolean; /** Part of a whole toy: leave out overstretched stitches. */ whole?: boolean
}) {
  const { stitches, roundStart } = layout
  const out = useMemo(() => outwardSign(stitches, layout.center), [stitches, layout.center])
  const hub = useMemo(() => {
    const first = stitches.slice(0, roundStart[1] ?? stitches.length)
    return [0, 1, 2].map((j) => first.reduce((a, s) => a + s.pos[j], 0) / Math.max(1, first.length))
  }, [stitches, roundStart])
  const yarn = useMemo(() => new Color(color), [color])
  const lit = useMemo(() => new Color(now ?? color), [now, color])
  const last = upTo ?? roundStart.length - 1
  const before = now ? roundStart[last - 1] : roundStart[last]
  const current = useMemo(
    () => (now ? Array.from({ length: Math.min(worked ?? Infinity, roundStart[last] - before) }, (_, i) => before + i) : []),
    [now, roundStart, last, before, worked],
  )
  // On a whole toy, leave out stitches stretched far past their real size: where a round jumps
  // between lumps they'd stick out like fringe. (Follow Along still draws every stitch.)
  const done = useMemo(() => {
    if (!whole) return doneIds(before)
    return doneIds(before).filter((i) => {
      const s = stitches[i]
      if (s.width > gauge.stitchWidth * 2) return false
      if (!s.parents.length) return true
      const far = Math.min(...s.parents.map((q) => Math.hypot(...[0, 1, 2].map((j) => stitches[q].pos[j] - s.pos[j]))))
      return far < gauge.rowHeight * Math.max(1, s.height) * 1.9
    })
  }, [whole, before, stitches, gauge])
  const shared = { stitches, gauge, out, hub, low }
  // The stuffing reaches up only as far as the last whole round.
  const inside = worked === undefined ? last : last - 1
  return (
    <>
      {filled && inside > 1 && rings.length > 1 && <Filling rings={rings} color={color} upTo={inside} />}
      <Yarn {...shared} ids={done} color={yarn} />
      {now && <Yarn {...shared} ids={current} color={lit} />}
    </>
  )
}

/** The face from the drawing. */
function Face({ toy, picture, onReady }: { toy: Toy; picture: string; onReady?: () => void }) {
  const [geometry, setGeometry] = useState<BufferGeometry | null>(null)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    let live = true
    faceMesh(picture, toy).catch(() => null).then((points) => {
      if (!live) return
      if (points) {
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(points, 3))
        setGeometry(g)
      } else setGeometry(null)
      invalidate()
      onReady?.()
    })
    return () => { live = false }
  }, [toy, picture, invalidate, onReady])
  return geometry && <mesh geometry={geometry}><meshBasicMaterial color="#232527" side={DoubleSide} /></mesh>
}

/** The stuffing of a whole toy: its surface, pulled in a little so the stitches sit on it. */
function Stuffing({ toy, colors }: { toy: Toy; colors: string[] }) {
  const geometry = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(toy.mesh.positions.slice(), 3))
    g.setIndex(new BufferAttribute(toy.mesh.index, 1))
    g.computeVertexNormals()
    const p = g.attributes.position, n = g.attributes.normal
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * 0.1, p.getY(i) - n.getY(i) * 0.1, p.getZ(i) - n.getZ(i) * 0.1)
    // One colour group per piece: their triangles are stored one piece after another.
    const { pieceOf } = toy.mesh
    for (let t = 0, from = 0; t <= pieceOf.length; t++)
      if (t === pieceOf.length || pieceOf[t] !== pieceOf[from]) { g.addGroup(from * 3, (t - from) * 3, pieceOf[from]); from = t }
    return g
  }, [toy])
  const key = colors.join()
  const materials = useMemo(() => key.split(',').map((c) => new MeshStandardMaterial({ color: new Color(c).multiplyScalar(0.72), roughness: 1, side: DoubleSide })), [key])
  return <mesh geometry={geometry} material={materials} />
}

/** Look straight at the toy from the front, framed like its drawing. */
function Aim({ x, y, size, from }: { x: number; y: number; size: number; from: Vec3 }) {
  const camera = useThree((s) => s.camera) as OrthographicCamera
  const controls = useThree((s) => s.controls) as { target: Vector3; update: () => void } | null
  const view = useThree((s) => s.size)
  useLayoutEffect(() => {
    camera.position.set(x + from[0] * 60, y + from[1] * 60, from[2] * 60)
    camera.zoom = Math.min(view.width, view.height) / size
    camera.near = 1
    camera.far = 200
    camera.lookAt(x, y, 0)
    camera.updateProjectionMatrix()
    controls?.target.set(x, y, 0)
    controls?.update()
  }, [camera, controls, x, y, size, from, view.width, view.height])
  return null
}

/** Light from over your shoulder, whichever way you look (`from`). */
function Lights({ from = FRONT }: { from?: Vec3 }) {
  const [x, y, z] = from
  return (
    <>
      <hemisphereLight args={['#ffffff', '#b9b3ac', 1.7]} />
      <directionalLight position={[x * 10 - z * 5, y * 10 + 9, z * 10 + x * 5]} intensity={2.1} />
      <directionalLight position={[x * 4 + z * 7, y * 4 + 1, z * 4 - x * 7]} intensity={0.35} />
    </>
  )
}

function Turn({ angle, size, around }: { angle: number; size: number; /** Room needed once it's turned. */ around: number }) {
  const camera = useThree((s) => s.camera) as OrthographicCamera
  const view = useThree((s) => s.size)
  const controls = useThree((s) => s.controls) as { target: Vector3; update: () => void } | null
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    if (!controls) return
    const t = controls.target
    const a = (angle * Math.PI) / 180
    camera.position.set(t.x + Math.sin(a) * 60, t.y + size * 0.15, t.z + Math.cos(a) * 60)
    camera.zoom = Math.min(view.width, view.height) / (angle === 0 ? size : Math.max(size, around))
    camera.updateProjectionMatrix()
    controls.update()
    invalidate()
  }, [angle, camera, controls, size, around, view.width, view.height, invalidate])
  return null
}

const FRONT: Vec3 = [0, 0, 1]

/** A whole toy. `still` = the exact front view, used to make the pictures in public/examples. */
export function ToyView({ toy, picture, colors, angle = 0, still = false, making = null, onReady }: {
  toy: Toy; picture: string; /** One per piece. */ colors: string[]; angle?: number; still?: boolean; /** Show it part-made. */ making?: Making | null; onReady?: () => void
}) {
  const { frame } = toy
  return (
    <Canvas orthographic frameloop="demand" dpr={still ? 2 : [1, 2]}
      gl={{ preserveDrawingBuffer: still, alpha: true, antialias: true, toneMapping: NoToneMapping }}>
      <Aim x={frame.x} y={frame.y} size={frame.size} from={FRONT} />
      <Lights />
      {!making && <Stuffing toy={toy} colors={colors} />}
      {toy.pieces.map((p, n) => (!making || n <= making.piece) && p.copies.map((c, i) => (
        <Piece key={p.name + i} layout={c.layout} rings={c.rings} color={colors[n]} gauge={toy.gauge} low={!still} filled={!!making} whole
          upTo={making && n === making.piece ? Math.min(making.round, c.onModel) : c.onModel} />
      )))}
      <group visible={!making}><Face toy={toy} picture={picture} onReady={onReady} /></group>
      {!still && <OrbitControls makeDefault enablePan={false} enableZoom={false} />}
      {!still && <Turn angle={angle} size={frame.size} around={frame.around} />}
    </Canvas>
  )
}

const CALM = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Turn a piece the way you hold it: magic ring at the bottom, working edge up,
 * and the first stitch of each round in front (or the broad side, if it's flat).
 */
function inHand(layout: Layout, flat: boolean): Quaternion {
  const { stitches, roundStart } = layout
  const mid = (from: number, to: number) => {
    const v = new Vector3()
    for (let i = from; i < to; i++) v.add(new Vector3(...stitches[i].pos))
    return v.divideScalar(Math.max(1, to - from))
  }
  const up = mid(0, stitches.length).sub(mid(0, roundStart[1] ?? stitches.length))
  if (up.length() < 1e-4) up.set(0, 1, 0)
  up.normalize()
  const front = new Vector3()
  for (let k = 0; k + 1 < roundStart.length; k++) front.add(new Vector3(...stitches[roundStart[k]].pos).sub(mid(roundStart[k], roundStart[k + 1])))
  front.addScaledVector(up, -front.dot(up))
  if (flat) {
    // The thinnest way through, going round the piece.
    const side = front.lengthSq() > 1e-6 ? front.clone().normalize() : new Vector3(0, 0, 1).addScaledVector(up, -up.z).normalize()
    const across = new Vector3().crossVectors(up, side)
    const c = mid(0, stitches.length)
    let least = Infinity
    const thin = new Vector3()
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI
      const d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(across, Math.sin(a))
      const spread = stitches.reduce((t, s) => t + ((s.pos[0] - c.x) * d.x + (s.pos[1] - c.y) * d.y + (s.pos[2] - c.z) * d.z) ** 2, 0)
      if (spread < least * 0.999) { least = spread; thin.copy(d) }
    }
    if (thin.dot(side) < 0) thin.negate()
    front.copy(thin)
  }
  if (front.lengthSq() < 1e-6) front.set(0, 0, 1).addScaledVector(up, -up.z)
  front.normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(up, front), up, front)).invert()
}

/** Where to look from at each round: straight at the disc while it's flat, then more from the side as it gets deep. */
function viewAt(layout: Layout, hold: Quaternion, round: number, stitch: number) {
  const made = layout.stitches.slice(0, layout.roundStart[round]).map((s) => new Vector3(...s.pos).applyQuaternion(hold))
  const c = made.reduce((a, v) => a.add(v), new Vector3()).divideScalar(made.length)
  let far = 0, low = Infinity, high = -Infinity, wide = 0
  for (const v of made) {
    far = Math.max(far, v.distanceTo(c))
    low = Math.min(low, v.y)
    high = Math.max(high, v.y)
    wide = Math.max(wide, Math.hypot(v.x - c.x, v.z - c.z))
  }
  const deep = Math.min(1, Math.max(0, ((high - low) / Math.max(1e-6, 2 * wide) - 0.1) / 0.5))
  const tilt = ((78 - 56 * deep * deep * (3 - 2 * deep)) * Math.PI) / 180
  // Close up while there's little to see, then back out as it grows.
  // Never closer than about 9 stitches across, or a tiny piece would fill the screen.
  const near = Math.max(layout.radius * 0.47, stitch * 9)
  const full = Math.max(layout.radius * 2.35, near * 1.01)
  const size = Math.max(near, Math.min(full, far * 3))
  const t = (size - near) / (full - near)
  return { size, tilt, center: c.lerp(new Vector3(...layout.center).applyQuaternion(hold), t) }
}

/** Moves the view smoothly from round to round. Once you've turned the piece yourself, it keeps your side. */
function Glide({ view, held }: { view: ReturnType<typeof viewAt>; held: React.RefObject<Group | null> }) {
  const camera = useThree((s) => s.camera) as OrthographicCamera
  const controls = useThree((s) => s.controls) as unknown as { update: () => void; addEventListener: (e: string, f: () => void) => void; removeEventListener: (e: string, f: () => void) => void } | null
  const invalidate = useThree((s) => s.invalidate)
  const at = useRef<{ size: number; tilt: number; center: Vector3 } | null>(null)
  const turned = useRef(false)
  const lights = useRef<Group>(null)
  useEffect(() => {
    if (!controls) return
    const grab = () => { turned.current = true }
    controls.addEventListener('start', grab)
    return () => controls.removeEventListener('start', grab)
  }, [controls])
  useEffect(() => { invalidate() }, [view, invalidate])
  useFrame(({ size: box }, delta) => {
    const now = (at.current ??= { size: view.size, tilt: view.tilt, center: view.center.clone() })
    const step = CALM ? 1 : 1 - Math.exp(-Math.min(delta, 0.05) * 9)
    now.size += (view.size - now.size) * step
    now.tilt += (view.tilt - now.tilt) * step
    now.center.lerp(view.center, step)
    const left = Math.abs(view.size - now.size) / view.size + Math.abs(view.tilt - now.tilt) + now.center.distanceTo(view.center) / view.size
    held.current?.position.copy(now.center).negate()
    camera.zoom = Math.min(box.width, box.height) / now.size
    camera.near = 1
    camera.far = 200
    if (!turned.current) {
      camera.position.set(0, -Math.sin(now.tilt) * 60, Math.cos(now.tilt) * 60)
      camera.lookAt(0, 0, 0)
    }
    camera.updateProjectionMatrix()
    controls?.update()
    lights.current?.quaternion.copy(camera.quaternion)
    if (left > 0.002) invalidate()
  })
  return <group ref={lights}><Lights /></group>
}

/** The marker you'd clip on the first stitch of the round. */
function Marker({ layout, round, gauge, out }: { layout: Layout; round: number; gauge: Gauge; out: number }) {
  const s = layout.stitches[layout.roundStart[round - 1]]
  const { position, turn } = useMemo(() => {
    const along = new Vector3(...s.tangent).normalize(), grow = new Vector3(...s.growth)
    const away = new Vector3().crossVectors(along, grow).normalize().multiplyScalar(out)
    const up = new Vector3().crossVectors(away, along)
    return {
      position: new Vector3(...s.pos).addScaledVector(away, gauge.stitchWidth * 0.35),
      turn: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(along, up, away)),
    }
  }, [s, gauge, out])
  return <mesh position={position} quaternion={turn}><torusGeometry args={[gauge.stitchWidth * 0.5, gauge.stitchWidth * 0.1, 10, 28]} /><meshStandardMaterial color="#17566b" roughness={0.45} /></mesh>
}

/**
 * One piece being made. The round you're on is in yellow: going to a later
 * round works its stitches on one by one, going back one takes them off again.
 */
export function PieceView({ toy, piece, round, color, finished = false }: { toy: Toy; piece: number; round: number; color: string; /** No round is being worked: show it plain. */ finished?: boolean }) {
  // On yellow yarn the yellow marker would vanish, so the rounds before it are shown darker.
  const yarn = useMemo(() => {
    const c = new Color(color), y = new Color('#f4b92f')
    const close = Math.hypot(c.r - y.r, c.g - y.g, c.b - y.b) < 0.33
    return close && !finished ? `#${c.multiplyScalar(0.45).getHexString()}` : color
  }, [color, finished])
  const p = toy.pieces[piece]
  const { layout, rings } = p.copies[0]

  const [part, setPart] = useState<{ round: number; n: number } | null>(null)
  const was = useRef({ layout, round })
  useLayoutEffect(() => {
    const before = was.current
    was.current = { layout, round }
    setPart(null)
    if (before.layout !== layout || before.round === round || round < before.round - 1 || finished || CALM) return
    const on = round > before.round, which = on ? round : before.round
    const all = layout.roundStart[which] - layout.roundStart[which - 1]
    const time = on ? 700 : 300
    const began = performance.now()
    let frame = 0
    const tick = () => {
      const t = Math.min(1, (performance.now() - began) / time)
      setPart(t < 1 ? { round: which, n: Math.round((on ? t : 1 - t) * all) } : null)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [layout, round, finished])
  const top = part?.round ?? round

  const hold = useMemo(() => inHand(layout, !!p.flat), [layout, p.flat])
  const view = useMemo(() => viewAt(layout, hold, round, toy.gauge.stitchWidth), [layout, hold, round, toy.gauge.stitchWidth])
  const out = useMemo(() => outwardSign(layout.stitches, layout.center), [layout])
  const held = useRef<Group>(null)
  return (
    <Canvas orthographic frameloop="demand" dpr={[1, 2]} gl={{ alpha: true, antialias: true, toneMapping: NoToneMapping }}>
      <group ref={held}>
        <group quaternion={hold}>
          {/* A pale ghost of the finished shape, so you can see where it's going. */}
          {rings.length > 1 && round < p.counts.length && <Filling rings={rings} color="#ffffff" faint />}
          <Piece layout={layout} rings={rings} color={yarn} gauge={toy.gauge} upTo={top} worked={part?.n} now={finished ? undefined : '#f4b92f'} low={layout.stitches.length > 1200} />
          {!finished && (part ? part.n > 0 : true) && <Marker layout={layout} round={top} gauge={toy.gauge} out={out} />}
        </group>
      </group>
      <Glide view={view} held={held} />
      <OrbitControls makeDefault enablePan={false} enableZoom={false} />
    </Canvas>
  )
}

// --- Pictures for the printed pattern ---

/** What to photograph: the whole toy from one side, or one piece the way it sits on the toy. */
export type Shot = { key: string; toward: Vec3 } | { key: string; piece: number }

/** Calls back with the picture once everything in it has been drawn. */
function Shutter({ ready, onShot }: { ready: boolean; onShot: (c: HTMLCanvasElement) => void }) {
  const frames = useRef(0)
  const { gl, invalidate } = useThree()
  useEffect(() => { invalidate() }, [ready, invalidate])
  useFrame(() => {
    if (!ready || frames.current > 4) return
    // This runs before a frame is drawn, so the canvas still shows the one before.
    if (++frames.current > 4) onShot(gl.domElement)
    else invalidate()
  })
  return null
}

function Scene({ toy, picture, colors, shot, onShot }: { toy: Toy; picture: string; colors: string[]; shot: Shot; onShot: (c: HTMLCanvasElement) => void }) {
  const [face, setFace] = useState(false)
  const { frame } = toy
  if ('piece' in shot) {
    const p = toy.pieces[shot.piece], c = p.copies[0]
    const middle = (stitches: Layout['stitches']) => [0, 1, 2].map((j) => { const v = stitches.map((s) => s.pos[j]); return (v.reduce((a, b) => Math.min(a, b), Infinity) + v.reduce((a, b) => Math.max(a, b), -Infinity)) / 2 })
    const [x, y, z] = middle(c.layout.stitches), body = middle(toy.pieces[0].copies[0].layout.stitches)
    // From the front, and a little from the side it sits on, so a wing isn't seen edge-on.
    const out = shot.piece === 0 ? [0, 0] : [x - body[0], z - body[2]]
    const far = Math.max(1, Math.hypot(...out))
    const toward = new Vector3((0.8 * out[0]) / far, 0.22, 1 + Math.max(0, out[1] / far)).normalize().toArray() as Vec3
    return (
      <>
        <Aim x={0} y={0} size={c.layout.radius * 2.35} from={toward} />
        <Lights from={toward} />
        <group position={[-x, -y, -z]}><Piece layout={c.layout} rings={c.rings} color={colors[shot.piece]} gauge={toy.gauge} upTo={p.counts.length} whole /></group>
        <Shutter ready onShot={onShot} />
      </>
    )
  }
  const front = shot.toward[0] === 0 && shot.toward[2] > 0
  return (
    <>
      <Aim x={frame.x} y={frame.y} size={front ? frame.size : Math.max(frame.size, frame.around)} from={shot.toward} />
      <Lights from={shot.toward} />
      <Stuffing toy={toy} colors={colors} />
      {toy.pieces.map((p, n) => p.copies.map((c, i) => <Piece key={p.name + i} layout={c.layout} rings={c.rings} color={colors[n]} gauge={toy.gauge} filled={false} whole upTo={c.onModel} />))}
      {/* The face is laid just in front of the stitches, so from the side it would stick out. */}
      {front && <Face toy={toy} picture={picture} onReady={() => setFace(true)} />}
      <Shutter ready={face || !front} onShot={onShot} />
    </>
  )
}

/** Takes the shots one after another, out of sight, and hands back each as a JPEG on a plain background. */
export function Photographer({ toy, picture, colors, shots, paper, onPicture }: { toy: Toy; picture: string; colors: string[]; shots: Shot[]; /** Background of each shot. */ paper: (s: Shot) => string; onPicture: (key: string, jpeg: string) => void }) {
  const [at, setAt] = useState(0)
  const shot = shots[at]
  if (!shot) return null
  return (
    <div className="darkroom" aria-hidden="true">
      <Canvas orthographic frameloop="demand" dpr={2} gl={{ preserveDrawingBuffer: true, alpha: true, antialias: true, toneMapping: NoToneMapping }}>
        <Scene key={shot.key} {...{ toy, picture, colors, shot }} onShot={(from) => {
          const c = document.createElement('canvas')
          c.width = c.height = 900
          const ctx = c.getContext('2d')!
          ctx.fillStyle = paper(shot)
          ctx.fillRect(0, 0, 900, 900)
          ctx.drawImage(from, 0, 0, 900, 900)
          onPicture(shot.key, c.toDataURL('image/jpeg', 0.88))
          setAt(at + 1)
        }} />
      </Canvas>
    </div>
  )
}
