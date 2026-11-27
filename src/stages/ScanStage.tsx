import { useState } from 'react'
import { inkBounds, toBlackOnWhite } from '../lib/sketch'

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

/** Turn any photo/scan of a drawing into a cropped, square, black-on-white PNG. */
function cleanUp(img: HTMLImageElement, threshold: number): string | null {
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
  const w = Math.round(img.width * scale)
  const h = Math.round(img.height * scale)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h)
  data.data.set(toBlackOnWhite(data.data, threshold))
  ctx.putImageData(data, 0, 0)

  const box = inkBounds(data.data, w, h)
  if (!box) return null
  // Center the drawing on a white square with a small margin.
  const side = Math.round(Math.max(box.width, box.height) * (1 + 2 * PAD))
  const out = document.createElement('canvas')
  out.width = out.height = side
  const octx = out.getContext('2d')!
  octx.fillStyle = 'white'
  octx.fillRect(0, 0, side, side)
  octx.drawImage(c, box.x, box.y, box.width, box.height,
    (side - box.width) / 2, (side - box.height) / 2, box.width, box.height)
  return out.toDataURL('image/png')
}

interface Props {
  sketch: string | null
  onSketch: (dataUrl: string | null) => void
}

export function ScanStage({ sketch, onSketch }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [threshold, setThreshold] = useState(150)
  const [error, setError] = useState<string | null>(null)

  const apply = (image: HTMLImageElement, t: number) => {
    const result = cleanUp(image, t)
    setError(result ? null : 'No lines found. Try moving the slider right.')
    onSketch(result)
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    const image = await loadImage(file)
    setImg(image)
    apply(image, threshold)
  }

  return (
    <div className="stage scan">
      <section>
        <h2>Upload your drawing</h2>
        <p>A photo or scan of a line drawing. Dark lines on light paper work best.</p>
        <input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
        {img && (
          <label className="row">
            Line darkness
            <input type="range" min={40} max={240} value={threshold}
              onChange={(e) => {
                const t = Number(e.target.value)
                setThreshold(t)
                apply(img, t)
              }} />
          </label>
        )}
        {error && <p className="error">{error}</p>}
      </section>
      <section className="previews">
        {img && <figure><img src={img.src} alt="Original upload" /><figcaption>Original</figcaption></figure>}
        {sketch && <figure><img src={sketch} alt="Cleaned sketch" /><figcaption>Cleaned up</figcaption></figure>}
      </section>
    </div>
  )
}
