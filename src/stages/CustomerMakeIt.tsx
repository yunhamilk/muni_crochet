// Follow Along, exactly as the customer sees it: the customer site's own
// "Make it" screen, shown inside the studio.
//
// The two sites have their own styles, and each would spoil the other's. So
// this lives in a "shadow root": a closed-off corner of the page where only
// the customer site's styles apply.

import { StrictMode, useEffect, useMemo, useRef } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import '@fontsource/zen-maru-gothic/latin-700.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import siteStyles from '../../site/src/styles.css?inline'
import { bookThemes, colorOf, yarnHex } from '../../site/src/colors'
import type { Choices } from '../../site/src/designs'
import { MakeIt } from '../../site/src/MakeIt'
import { buildToy, withLabels } from '../../site/src/toy'
import type { Gauge, PatternResult } from '../lib/pieces'
import type { MeshData } from '../lib/slice'

/** In a shadow root, ":root" and "rem" still mean the studio's page, so spell them out. (The customer site's text size is 18px.) */
const STYLES = siteStyles.replaceAll(':root', ':host').replace(/(\d*\.?\d+)rem\b/g, (_, n) => `${Number(n) * 18}px`) + `
  :host { display: block; height: 100%; overflow: auto; }
  .make.make-full.text-0 { height: max(680px, 100%); }`

export function CustomerMakeIt({ pattern, placed, heightCm, gauge, picture, id, choices }: {
  pattern: PatternResult; placed: MeshData; heightCm: number; gauge: Gauge; picture: string | null
  /** Keeps your place: the order's code, or where the model came from. */
  id: string
  /** The customer's colours and part names, for an order. */
  choices?: Partial<Choices>
}) {
  const host = useRef<HTMLDivElement>(null)
  const root = useRef<Root | null>(null)
  const toy = useMemo(() => withLabels(buildToy({ pieces: pattern.pieces, warnings: pattern.warnings, positions: Float32Array.from(placed.positions) }, heightCm, gauge), choices?.labels), [pattern, placed, heightCm, gauge, choices])

  useEffect(() => {
    const shadow = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' })
    const style = document.createElement('style')
    style.textContent = STYLES
    const place = document.createElement('div')
    place.style.height = '100%'
    shadow.replaceChildren(style, place)
    const made = (root.current = createRoot(place))
    // React doesn't like one page being cleared while another is drawing, so wait a moment.
    return () => { root.current = null; setTimeout(() => made.unmount()) }
  }, [])

  useEffect(() => {
    const own = choices?.own ?? null
    const color = choices?.color ?? yarnHex('rose')
    const parts = choices?.parts && Object.keys(choices.parts).length ? choices.parts : bookThemes(toy, 1, 1)[0].colors
    const all = { inches: heightCm / 2.54, color, own, parts, labels: choices?.labels ?? {}, themes: [] } as Choices
    root.current?.render(
      <StrictMode>
        <MakeIt full studio toy={toy} id={id} choices={all} colors={toy.pieces.map((p) => colorOf(parts, color, p))} picture={picture ?? ''} panel="sky" ready isExample={false} />
      </StrictMode>,
    )
  }, [toy, id, picture, heightCm, choices])

  return <div ref={host} className="customer-make-it" />
}
