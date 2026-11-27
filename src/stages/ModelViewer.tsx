import { useEffect, useMemo } from 'react'
import { Canvas } from '@react-three/fiber'
import { Bounds, Grid, OrbitControls } from '@react-three/drei'
import { BufferAttribute, BufferGeometry } from 'three'
import type { MeshData } from '../lib/slice'

interface Props {
  /** The model to show. Without one, a sphere stands in. */
  mesh?: MeshData | null
  /** Draw a floor grid (1 cm squares) under the model. */
  floor?: boolean
}

/** Shows a 3D model. Drag to rotate, scroll to zoom, right-drag to pan. */
export function ModelViewer({ mesh, floor = false }: Props) {
  const geometry = useMemo(() => {
    if (!mesh) return null
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(Float32Array.from(mesh.positions), 3))
    if (mesh.index) g.setIndex(new BufferAttribute(Uint32Array.from(mesh.index), 1))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }, [mesh])
  useEffect(() => () => geometry?.dispose(), [geometry])

  return (
    <div className="viewer">
      <Canvas camera={{ position: [0, 1.5, 4], fov: 45 }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[3, 4, 5]} intensity={1.2} />
        <directionalLight position={[-4, -2, -3]} intensity={0.4} />
        {/* Bounds zooms the camera to fit whatever model is inside. */}
        <Bounds key={geometry?.uuid ?? 'sphere'} fit clip observe margin={1.3}>
          {geometry ? (
            <mesh geometry={geometry}>
              <meshStandardMaterial color="#e8a0b4" roughness={0.8} />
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
