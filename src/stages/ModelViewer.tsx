import { useEffect, useMemo } from 'react'
import { Canvas, type ThreeEvent } from '@react-three/fiber'
import { Bounds, Grid, OrbitControls } from '@react-three/drei'
import { BufferAttribute, BufferGeometry } from 'three'
import type { MeshData } from '../lib/slice'

interface Props {
  /** The model to show. Without one, a sphere stands in. */
  mesh?: MeshData | null
  /** Draw a floor grid (1 cm squares) under the model. */
  floor?: boolean
  /** Color every triangle: r, g, b (0–1) per triangle, in the mesh's triangle order. */
  faceColors?: Float32Array | null
  /** Called with the clicked triangle's number and the three points of it. */
  onFaceClick?: (face: number, corners: [number, number, number]) => void
  /** The camera re-fits when this changes (default: when `mesh` is a new object). Lets a model change shape without the view jumping. */
  fitKey?: object | string | null
}

/** A number per mesh object, so the camera re-fits for a new or resized model but not for a color change. */
const meshIds = new WeakMap<object, number>()
let nextMeshId = 1
const meshId = (m: object) => meshIds.get(m) ?? (meshIds.set(m, nextMeshId++), nextMeshId - 1)

/** Shows a 3D model. Drag to rotate, scroll to zoom, right-drag to pan. */
export function ModelViewer({ mesh, floor = false, faceColors, onFaceClick, fitKey }: Props) {
  const geometry = useMemo(() => {
    if (!mesh) return null
    const g = new BufferGeometry()
    const pos = Float32Array.from(mesh.positions)
    if (faceColors && mesh.index) {
      // Each triangle gets its own three corners so it can have its own color.
      const idx = mesh.index
      const flat = new Float32Array(idx.length * 3)
      const colors = new Float32Array(idx.length * 3)
      for (let i = 0; i < idx.length; i++) {
        for (let k = 0; k < 3; k++) {
          flat[i * 3 + k] = pos[idx[i] * 3 + k]
          colors[i * 3 + k] = faceColors[Math.floor(i / 3) * 3 + k]
        }
      }
      g.setAttribute('position', new BufferAttribute(flat, 3))
      g.setAttribute('color', new BufferAttribute(colors, 3))
    } else {
      g.setAttribute('position', new BufferAttribute(pos, 3))
      if (mesh.index) g.setIndex(new BufferAttribute(Uint32Array.from(mesh.index), 1))
    }
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }, [mesh, faceColors])
  useEffect(() => () => geometry?.dispose(), [geometry])

  const click = (e: ThreeEvent<MouseEvent>) => {
    // Ignore the end of a drag (rotating the view), only count real clicks.
    if (!onFaceClick || e.faceIndex == null || !mesh?.index || e.delta > 4) return
    e.stopPropagation()
    const t = e.faceIndex
    onFaceClick(t, [mesh.index[t * 3], mesh.index[t * 3 + 1], mesh.index[t * 3 + 2]])
  }

  return (
    <div className="viewer">
      <Canvas camera={{ position: [0, 1.5, 4], fov: 45 }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[3, 4, 5]} intensity={1.2} />
        <directionalLight position={[-4, -2, -3]} intensity={0.4} />
        {/* Bounds zooms the camera to fit whatever model is inside (when the model changes, not its colors). */}
        <Bounds key={typeof fitKey === 'string' ? fitKey : fitKey ? meshId(fitKey) : mesh ? meshId(mesh) : 'sphere'} fit clip observe margin={1.3}>
          {geometry ? (
            <mesh geometry={geometry} onClick={click}>
              <meshStandardMaterial color={faceColors ? 'white' : '#e8a0b4'} vertexColors={!!faceColors} roughness={0.8} />
            </mesh>
          ) : (
            <mesh>
              <sphereGeometry args={[1, 32, 24]} />
              <meshStandardMaterial color="#e8a0b4" />
            </mesh>
          )}
        </Bounds>
        {floor && <Grid args={[40, 40]} cellSize={1} sectionSize={5} infiniteGrid fadeDistance={60} cellColor="#d9c9c0" sectionColor="#c76b86" />}
        <OrbitControls makeDefault />
      </Canvas>
    </div>
  )
}
