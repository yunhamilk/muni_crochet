// Talk to the free TripoSG-scribble demo on Hugging Face ("the Space"):
// send the drawing + a short description, get back a 3D model (.glb file).
//
// The Space runs on shared free GPUs ("ZeroGPU"): requests wait in a queue,
// and each visitor gets a small daily amount of GPU time. When that runs out
// the Space answers with an error until the quota refills.

import { Client, handle_file } from '@gradio/client'

export const SPACE_ID = 'VAST-AI/TripoSG-scribble'

export interface GenerateOptions {
  /** The drawing as an image (black lines on white). */
  sketch: Blob
  /** What it is, e.g. "a round plush bear". Empty = the Space guesses from the drawing. */
  prompt: string
  /** 0..1: how closely to follow the drawing (the Space's default is 0.4). */
  scribbleConfidence: number
  /** 0..1: how much the text matters (default 1). */
  promptConfidence?: number
  /** Same seed + same inputs = same result. */
  seed: number
  /** Called with a short human-readable progress message. */
  onProgress?: (message: string) => void
  /** Abort to stop waiting (the Space may still finish the job). */
  signal?: AbortSignal
  /**
   * Optional Hugging Face access token (starts with "hf_"). Without one you get
   * only a few free runs a day; a free Hugging Face account gets more.
   */
  token?: string
}

export interface GenerateResult {
  glb: ArrayBuffer
  /** The prompt the Space actually used (it writes one if ours was empty). */
  promptUsed: string
  seconds: number
}

/** Turn a status update from the Space into a short sentence for the user. */
export function describeStatus(s: { stage: string; position?: number; size?: number; eta?: number }): string {
  if (s.stage === 'pending') {
    if (s.position != null && s.position > 0) {
      const eta = s.eta != null ? `, about ${Math.ceil(s.eta)} s` : ''
      return `Waiting in line: ${s.position} ahead of you${eta}`
    }
    return s.eta != null ? `Starting… (usually about ${Math.ceil(s.eta)} s)` : 'Starting…'
  }
  if (s.stage === 'generating') return 'Building the 3D shape…'
  if (s.stage === 'complete') return 'Done, downloading the model…'
  return s.stage
}

/** Make the Space's error messages easier to act on. */
export function explainError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('quota') || m.includes('runs limit'))
    return `The free Hugging Face GPU allowance has run out (${message}). Add a free Hugging Face token below for more, try again later, or load a .glb file instead.`
  if (m.includes('paused') || m.includes('sleeping') || m.includes('building') || m.includes('starting'))
    return `The AI service isn't awake right now (${message}). Try again in a few minutes.`
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('could not resolve') || m.includes('could not get'))
    return `Couldn't reach Hugging Face. Check your internet connection. (${message})`
  return message
}

/** Draw the sketch onto a 512×512 white square, the size the Space's canvas uses. */
export async function sketchToBlob(dataUrl: string, size = 512): Promise<Blob> {
  const img = new Image()
  img.src = dataUrl
  await img.decode()
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(img, 0, 0, size, size)
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the sketch'))), 'image/png'))
}

export async function generate3D(opts: GenerateOptions): Promise<GenerateResult> {
  const t0 = performance.now()
  const say = opts.onProgress ?? (() => {})
  say('Connecting to the AI service…')
  let client: Client
  try {
    client = await Client.connect(SPACE_ID, {
      events: ['data', 'status'],
      ...(opts.token?.startsWith('hf_') ? { token: opts.token as `hf_${string}` } : {}),
      status_callback: (s) => {
        if (s.status !== 'running') say(`AI service: ${s.message || s.status}`)
      },
    })
  } catch (e) {
    throw new Error(explainError(errorText(e)))
  }

  // The Space's drawing box (an ImageEditor) takes a background, layers, and the
  // finished picture ("composite"). The model only reads the composite.
  const image = handle_file(opts.sketch)
  const job = client.submit('/generate_3d', {
    scribble_image_dict: { background: image, layers: [], composite: image },
    prompt: opts.prompt,
    scribble_confidence: opts.scribbleConfidence,
    text_confidence: opts.promptConfidence ?? 1,
    seed: opts.seed,
  })
  const onAbort = () => job.cancel()
  opts.signal?.addEventListener('abort', onAbort)

  try {
    for await (const msg of job) {
      if (opts.signal?.aborted) throw new Error('Cancelled')
      if (msg.type === 'status') {
        if (msg.stage === 'error') throw new Error(explainError(errorText(msg.message) || 'The AI service reported an error.'))
        say(describeStatus(msg))
      } else if (msg.type === 'data') {
        const [file, promptUsed] = msg.data as [{ url?: string } | null, string]
        if (!file?.url) throw new Error("The AI service didn't make a model from this drawing. Try a different prompt or seed.")
        say('Downloading the model…')
        const res = await fetch(file.url, { signal: opts.signal })
        if (!res.ok) throw new Error(`Couldn't download the model (HTTP ${res.status}).`)
        const glb = await res.arrayBuffer()
        return { glb, promptUsed, seconds: (performance.now() - t0) / 1000 }
      }
    }
  } finally {
    opts.signal?.removeEventListener('abort', onAbort)
  }
  throw new Error(opts.signal?.aborted ? 'Cancelled' : 'The AI service stopped without sending a model.')
}

function errorText(e: unknown): string {
  if (e == null) return ''
  if (typeof e === 'string') return e
  if (e instanceof Error) return e.message
  if (Array.isArray(e)) return e.map((x) => (x as { message?: string }).message ?? String(x)).join('; ')
  const m = (e as { message?: unknown }).message
  return typeof m === 'string' ? m : JSON.stringify(e)
}
