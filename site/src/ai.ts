// Ask the AI for a 3D shape, then split it into pieces. Our server counts the
// request and makes the shape on our own AI. If that's down, we say so. The
// Hugging Face ways below are kept for later: they only run if the server has
// an HF_TOKEN, or if there is no AI of our own (a plain copy of the site).

import { run } from './designs'
import { notCounted, ServerError, startShape, waitForShape, type Retry } from './online'
import type { Shape } from './pipeline'

export type Trouble = 'limit' | 'toomany' | 'human' | 'off' | 'messy' | 'stopped'
export class AiError extends Error {
  trouble: Trouble
  constructor(trouble: Trouble, message: string) {
    super(message)
    this.trouble = trouble
  }
}

/** `retry`: trying a design again after "Not quite", which the server lets its maker do once for free. */
export async function shapeFromDrawing(picture: string, what: string, seed: number, human: string | null, say: (message: string) => void, signal: AbortSignal, retry?: Retry): Promise<Shape> {
  let glb: ArrayBuffer | null = null
  let counted = false
  try {
    const { generate3D, sketchToBlob } = await import('../../src/lib/tripoSpace')
    const sketch = await sketchToBlob(picture)
    try {
      say('Building the 3D shape…')
      const { glb: made, wait } = await startShape(sketch, what, seed, human, signal, retry)
      counted = true
      if (made) glb = made
      else if (wait) glb = await waitForShape(wait, say, signal)
    } catch (e) {
      if (signal.aborted) throw e
      if (e instanceof ServerError && e.status === 429) throw new AiError('toomany', e.message)
      if (e instanceof ServerError && e.status === 403) throw new AiError('human', e.message)
      if (e instanceof ServerError && e.message === 'full') throw new AiError('limit', e.message)
      // Anything else from our server, except "there is none" or a Hugging Face job that failed.
      if (!counted && !(e instanceof ServerError && e.message === 'no server')) throw new AiError('off', String(e))
      console.warn('our server:', e)
    }
    if (!glb) glb = (await generate3D({ sketch, prompt: what, scribbleConfidence: 0.4, seed, onProgress: say, signal })).glb
  } catch (e) {
    if (signal.aborted) throw new AiError('stopped', 'Stopped')
    if (e instanceof AiError) throw e
    const message = e instanceof Error ? e.message : String(e)
    console.warn('AI service:', message)
    if (counted) await notCounted(retry)
    throw new AiError(/quota|allowance|runs limit/i.test(message) ? 'limit' : 'off', message)
  }
  say('Finding the pieces to crochet…')
  try {
    return await run<Shape>({ do: 'analyse', glb })
  } catch (e) {
    console.warn('Pieces:', e)
    if (counted) await notCounted(retry)
    throw new AiError('messy', String(e))
  }
}
