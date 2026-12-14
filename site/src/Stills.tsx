// Development only: /__still/bunny shows one toy alone, so scripts/make-examples.mjs can photograph
// it and scripts/record-clip.mjs can film it being made.
import { useEffect, useState } from 'react'
import { colorOf } from './colors'
import { useDesign, useToy } from './designs'
import { exampleById } from './examples'
import { ToyView } from './Toy3D'
import { makingOf, type Making } from './toy'

declare global {
  interface Window { film?: { moments: (Making & { ms: number })[]; show: (m: Making | null) => void } }
}

export default function Stills({ id }: { id: string }) {
  const design = useDesign(id, true)
  const { toy } = useToy(design, design?.inches ?? 8)
  const [ready, setReady] = useState(false)
  const [making, setMaking] = useState<Making | null>(null)
  useEffect(() => { if (toy) window.film = { moments: makingOf(toy), show: setMaking } }, [toy])
  if (!design || !toy) return null
  return (
    <div className={exampleById(id)!.panel} style={{ width: 640, height: 640 }} data-ready={ready}>
      <ToyView toy={toy} picture={design.picture} colors={toy.pieces.map((p) => colorOf(design.parts ?? {}, design.color, p))} still making={making} onReady={() => setReady(true)} />
    </div>
  )
}
