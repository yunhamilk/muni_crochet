// A side-by-side demo for recording videos (open the app with ?demo=split).
//
// Left: the whole toy, with the body colored in. Right: the body being
// crocheted, stitch by stitch, in yarn. Both views use the same camera (same
// angle, same scale), so you can see the right side is making the left
// side's body. A recording script drives it frame by frame through
// window.splitDemo: how many steps are done, how stuffed it is, and how far
// the view has turned.

import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { layoutStitches, stuff, type Layout } from '../lib/followAlong'
import { DEFAULT_PLACEMENT, meshDataFromObject, placeMesh, removeFloaters } from '../lib/meshPrep'
import { partsFromCuts, preparePartModel, suggestCuts } from '../lib/parts'
import { patternFromParts, pieceShapes } from '../lib/partPattern'
import { DEFAULT_GAUGE } from '../lib/pieces'
import { simplifyMesh } from '../lib/simplify'
import type { MeshData } from '../lib/slice'
import { doneIds, outwardSign, Yarn } from '../stages/FollowAlongStage'

/** The body on the left, and the finished rounds on the right: the same color, so they read as the same thing. */
const BODY = new Color('#2f7cf6')
/** The other parts of the toy (ears, legs): quiet, so the body stands out. */
const OTHER = new Color('#dcd6d2')
/** The round being made. */
const NOW = new Color('#ff2d7a')
/** The stitch being made. */
const LATEST = new Color('#ffc400')
const BACKGROUND = '#f7efe9'
/** Camera field of view (degrees), and the direction it looks from (as Follow Along's first view). */
const FOV = 40
const FROM = new Vector3(0.35, 0.45, 0.82).normalize()

/** What one frame shows. */
export interface DemoFrame {
  /** Steps done so far, counting from the first step of round 1. */
  steps: number
  /** How firmly it's stuffed, 0–1. */
  stuffing: number
  /** How far the view has turned round the toy (degrees). */
  turn: number
}

interface Scene {
  /** The whole toy, colored: body in BODY, the rest in OTHER. */
  toy: BufferGeometry
  layout: Layout
  open: boolean
  /** Where the camera looks, and how far away it is. */
  center: Vector3
  distance: number
  /** Every step in order: [round, step index]. */
  order: [number, number][]
}

declare global {
  interface Window {
    splitDemo?: {
      load: (glb: ArrayBuffer) => Promise<{ steps: number; rounds: number }>
      show: (f: DemoFrame) => Promise<void>
    }
  }
}

async function buildScene(glb: ArrayBuffer): Promise<Scene> {
  const gltf = await new GLTFLoader().parseAsync(glb, '')
  const mesh = removeFloaters(meshDataFromObject(gltf.scene)).mesh
  // The same steps as the app: lighten the model, find the pieces, stand it up, write the pattern.
  const pm = preparePartModel(await simplifyMesh(mesh))
  const grouping = partsFromCuts(pm, suggestCuts(pm))
  const placed = placeMesh(pm.mesh, DEFAULT_PLACEMENT)
  const shapes = pieceShapes(placed, grouping)
  const pattern = patternFromParts(shapes, grouping, DEFAULT_GAUGE)
  const body = pattern.pieces.find((p) => p.name === 'Body') ?? pattern.pieces[0]
  const layout = layoutStitches(body.chart!, body.rings ?? [], DEFAULT_GAUGE.stitchWidth, DEFAULT_GAUGE.rowHeight)
  const toy = toyGeometry(placed, grouping.faceParts)
  // Frame the whole toy (so the body is in the same place on both sides).
  toy.computeBoundingSphere()
  const sphere = toy.boundingSphere!
  const distance = (sphere.radius / Math.sin(((FOV / 2) * Math.PI) / 180)) * 1.02
  const order: [number, number][] = []
  layout.rounds.forEach((steps, r) => steps.forEach((_, i) => order.push([r, i])))
  return { toy, layout, open: !!body.open, center: sphere.center.clone(), distance, order }
}

/** The toy with smooth shading, each triangle colored by its part. */
function toyGeometry(mesh: MeshData, faceParts: Int32Array): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(Float32Array.from(mesh.positions), 3))
  g.setIndex(new BufferAttribute(Uint32Array.from(mesh.index!), 1))
  g.computeVertexNormals()
  const flat = g.toNonIndexed()
  const colors = new Float32Array(flat.attributes.position.count * 3)
  for (let t = 0; t < faceParts.length; t++) {
    const c = faceParts[t] === 0 ? BODY : OTHER
    for (let k = 0; k < 3; k++) c.toArray(colors, (t * 3 + k) * 3)
  }
  flat.setAttribute('color', new BufferAttribute(colors, 3))
  return flat
}

/** Puts the camera where both views share it. */
function Camera({ center, distance, turn }: { center: Vector3; distance: number; turn: number }) {
  const camera = useThree((s) => s.camera)
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(() => {
    const dir = FROM.clone().applyAxisAngle(new Vector3(0, 1, 0), (turn * Math.PI) / 180)
    camera.position.copy(center).addScaledVector(dir, distance)
    camera.near = distance / 100
    camera.far = distance * 10
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, center, distance, turn, invalidate])
  return null
}

function Lights() {
  return (
    <>
      <hemisphereLight args={['#ffffff', '#d9c9c0', 1]} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} />
      <directionalLight position={[-4, -2, -3]} intensity={0.4} />
    </>
  )
}

function View({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ width: 1024, height: 1024, background: BACKGROUND }}>
      <Canvas dpr={2} camera={{ fov: FOV }} gl={{ antialias: true, preserveDrawingBuffer: true }}>
        {children}
      </Canvas>
    </div>
  )
}

export default function SplitDemo() {
  const [scene, setScene] = useState<Scene | null>(null)
  const [frame, setFrame] = useState<DemoFrame>({ steps: 0, stuffing: 0, turn: 0 })
  const [drawn, setDrawn] = useState<(() => void) | null>(null)

  useEffect(() => {
    window.splitDemo = {
      load: async (glb) => {
        const s = await buildScene(glb)
        setScene(s)
        return { steps: s.order.length, rounds: s.layout.rounds.length }
      },
      // Resolves once the frame is on screen (two animation frames after React draws it).
      show: (f) => new Promise((done) => {
        setFrame(f)
        setDrawn(() => () => requestAnimationFrame(() => requestAnimationFrame(() => done())))
      }),
    }
  }, [])
  useEffect(() => {
    if (!drawn) return
    drawn()
    setDrawn(null)
  }, [drawn])

  const stuffed = useMemo(() => (scene ? stuff(scene.layout, frame.stuffing, DEFAULT_GAUGE.rowHeight, scene.open) : null), [scene, frame.stuffing])
  const out = useMemo(() => (scene ? outwardSign(scene.layout.stitches, scene.layout.center) : 1), [scene])
  const hub = useMemo(() => {
    if (!scene) return [0, 0, 0]
    const { stitches, roundStart } = scene.layout
    const first = stitches.slice(0, roundStart[1] ?? stitches.length)
    return [0, 1, 2].map((j) => first.reduce((a, s) => a + s.pos[j], 0) / Math.max(1, first.length))
  }, [scene])

  // Which stitches are done, which are this round's, and which one is being made.
  const shown = useMemo(() => {
    if (!scene) return null
    const { layout, order } = scene
    const n = Math.max(0, Math.min(order.length, Math.round(frame.steps)))
    if (n === 0) return { done: [], now: [], latest: [] }
    const [round, step] = order[n - 1]
    const steps = layout.rounds[round]
    const now = steps.slice(0, step + 1).flatMap((s) => s.made)
    // Once it's all made, nothing is being made any more.
    const latest = n < order.length ? steps[step].made : []
    return { done: doneIds(layout.roundStart[round]), now, latest }
  }, [scene, frame.steps])

  if (!scene || !stuffed || !shown) {
    return <p style={{ padding: 24, fontFamily: 'sans-serif' }}>Split demo: waiting for a model (window.splitDemo.load).</p>
  }
  const cam = <Camera center={scene.center} distance={scene.distance} turn={frame.turn} />
  return (
    <div style={{ display: 'flex', width: 2048, height: 1024 }}>
      <View>
        <Lights />
        {cam}
        <mesh geometry={scene.toy}>
          <meshStandardMaterial vertexColors roughness={0.75} />
        </mesh>
      </View>
      <View>
        <Lights />
        {cam}
        <Yarn stitches={stuffed.stitches} ids={shown.done} color={BODY} gauge={DEFAULT_GAUGE} out={out} hub={hub} />
        <Yarn stitches={stuffed.stitches} ids={shown.now} color={NOW} gauge={DEFAULT_GAUGE} out={out} hub={hub} highlight={shown.latest} latest={LATEST} />
      </View>
    </div>
  )
}
