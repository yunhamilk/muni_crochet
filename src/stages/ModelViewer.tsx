import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'

// Placeholder: a sphere standing in for the user's model. Drag to rotate, scroll to zoom.
export function ModelViewer() {
  return (
    <div className="viewer">
      <Canvas camera={{ position: [0, 0, 4] }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[3, 4, 5]} intensity={1.2} />
        <mesh>
          <sphereGeometry args={[1, 32, 24]} />
          <meshStandardMaterial color="#e8a0b4" wireframe={false} />
        </mesh>
        <OrbitControls />
      </Canvas>
    </div>
  )
}
