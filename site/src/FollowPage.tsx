// "Make it" filling the screen: for a phone propped up beside your crochet.

import { useMemo } from 'react'
import { pretend } from './app'
import { colorOf } from './colors'
import { Missing } from './Design'
import { useChoices, useDesign, useToy, type Design } from './designs'
import { exampleById } from './examples'
import { MakeIt } from './MakeIt'
import { withLabels } from './toy'

export function FollowPage({ id, isExample }: { id: string; isExample: boolean }) {
  const design = useDesign(id, isExample)
  if (design === undefined) return <main className="wrap page loading">Opening the design…</main>
  return design ? <Full id={id} isExample={isExample} design={design} /> : <Missing />
}

function Full({ id, isExample, design: d }: { id: string; isExample: boolean; design: Design }) {
  const { design: pretended } = pretend.use()
  const [choices, , gauge] = useChoices(id, d)
  const { toy: plain, failed } = useToy(d, choices.inches, gauge)
  const toy = useMemo(() => plain && withLabels(plain, choices.labels), [plain, choices.labels])
  if (failed) return <Missing />
  if (!toy) return <main className="wrap page loading">Counting the stitches…</main>
  return (
    <main className="follow-page">
      <h1 className="sr-only">Follow Along: {d.name}</h1>
      <MakeIt full toy={toy} id={id} choices={choices} colors={toy.pieces.map((p) => colorOf(choices.parts, choices.color, p))} picture={d.picture}
        panel={exampleById(id)?.panel ?? 'sky'} ready={!isExample && (pretended === 'ready' || d.status === 'ready')} isExample={isExample} />
    </main>
  )
}
