import { useEffect, useState } from 'react'
import { inkBounds, toBlackOnWhite } from '../lib/sketch'
import { removeLooseLines } from '../lib/looseLines'

const MAX_SIDE = 1024 // keep uploads small; models resize anyway
const PAD = 0.08 // white margin around the drawing after cropping

/** Load a File into an <img> element. */
function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

type Box = { x: number; y: number; width: number; height: number }

/** Paint a 1/0 ink mask as an image: ink black (or `removedColor` where `removed` is set). */
function paint(kept: Uint8Array, removed: Uint8Array | null, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  const data = ctx.createImageData(w, h)
  const d = data.data
  for (let i = 0; i < kept.length; i++) {
    const [r, g, b] = kept[i] ? [0, 0, 0] : removed?.[i] ? [230, 60, 60] : [255, 255, 255]
    d[i * 4] = r
    d[i * 4 + 1] = g
    d[i * 4 + 2] = b
    d[i * 4 + 3] = 255
  }
  ctx.putImageData(data, 0, 0)
  return c
}

/** Center part of a canvas on a white square with a small margin, as a PNG. */
function squareCrop(src: HTMLCanvasElement, box: Box): string {
  const side = Math.round(Math.max(box.width, box.height) * (1 + 2 * PAD))
  const out = document.createElement('canvas')
  out.width = out.height = side
  const ctx = out.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, side, side)
  ctx.drawImage(src, box.x, box.y, box.width, box.height,
    (side - box.width) / 2, (side - box.height) / 2, box.width, box.height)
  return out.toDataURL('image/png')
}

interface Cleaned {
  /** What gets sent on: pure black on white, loose lines erased. */
  sketch: string
  /** What the user sees: erased lines shown in red. */
  preview: string
  erased: number
}

/**
 * Turn any photo/scan of a drawing into a cropped, square, black-on-white PNG.
 * `looseLength` (0–1) erases loose lines up to that fraction of the drawing's size.
 */
function cleanUp(img: HTMLImageElement, threshold: number, looseLength: number): Cleaned | null {
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
  const w = Math.round(img.width * scale)
  const h = Math.round(img.height * scale)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, w, h)
  const bw = toBlackOnWhite(ctx.getImageData(0, 0, w, h).data, threshold)
  const box = inkBounds(bw, w, h)
  if (!box) return null

  const mask = new Uint8Array(w * h)
  for (let i = 0; i < mask.length; i++) mask[i] = bw[i * 4] === 0 ? 1 : 0
  const { kept, removed, count } = removeLooseLines(mask, w, h, Math.round(looseLength * Math.max(box.width, box.height)))

  // Crop the result to what's left, so erased whiskers don't leave empty space.
  const keptBw = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < kept.length; i++) keptBw[i * 4] = kept[i] ? 0 : 255
  const keptBox = inkBounds(keptBw, w, h) ?? box
  return {
    sketch: squareCrop(paint(kept, null, w, h), keptBox),
    preview: count ? squareCrop(paint(kept, removed, w, h), box) : squareCrop(paint(kept, null, w, h), keptBox),
    erased: count,
  }
}

interface Props {
  sketch: string | null
  onSketch: (dataUrl: string | null) => void
}

export function ScanStage({ sketch, onSketch }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [threshold, setThreshold] = useState(150)
  const [loose, setLoose] = useState(0) // percent of the drawing's size; 0 = off
  const [result, setResult] = useState<Cleaned | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Redo the cleanup when a setting changes (after a short pause, so dragging a
  // slider stays smooth on big drawings).
  useEffect(() => {
    if (!img) return
    const id = setTimeout(() => {
      const r = cleanUp(img, threshold, loose / 100)
      setResult(r)
      setError(r ? null : 'No lines found. Try moving the "Line darkness" slider right.')
      onSketch(r?.sketch ?? null)
    }, 120)
    return () => clearTimeout(id)
  }, [img, threshold, loose, onSketch])

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setImg(await loadImage(file))
  }

  return (
    <div className="stage scan">
      <section>
        <h2>Upload your drawing</h2>
        <p>A photo or scan of a line drawing. Dark lines on light paper work best.</p>
        <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
        {img && (
          <>
            <label className="row">
              Line darkness
              <input type="range" min={40} max={240} value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))} />
            </label>
            <label className="row">
              Remove loose lines
              <input type="range" min={0} max={30} value={loose}
                onChange={(e) => setLoose(Number(e.target.value))} />
              <span className="muted">{loose === 0 ? 'off' : `up to ${loose}% of the drawing`}</span>
            </label>
            <p className="muted small">
              Erases lines with a free end, like whiskers, fur flicks and stray marks. These can make the 3D
              model sprout spikes. Outlines that close into a shape are never erased, however thin they
              are. Slide right to erase longer lines too. Lines to be erased show in <span className="erased">red</span>.
              {result && loose > 0 && ` (${result.erased} erased)`}
            </p>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </section>
      <section className="previews">
        {img && <figure><img src={img.src} alt="Original upload" /><figcaption>Original</figcaption></figure>}
        {(result?.preview ?? sketch) && (
          <figure>
            <img src={result?.preview ?? sketch!} alt="Cleaned sketch" />
            <figcaption>Cleaned up</figcaption>
          </figure>
        )}
      </section>
    </div>
  )
}
