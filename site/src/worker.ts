// Runs the heavy parts of the pipeline away from the page, so it never freezes.
import { analyse, measure, type Shape } from './pipeline'
import type { Gauge } from '../../src/lib/pieces'

export type Job = { do: 'analyse'; glb: ArrayBuffer } | { do: 'measure'; shape: Shape; heightCm: number; gauge: Gauge }

self.onmessage = async (e: MessageEvent<{ id: number; job: Job }>) => {
  const { id, job } = e.data
  try {
    const result = job.do === 'analyse' ? await analyse(job.glb) : measure(job.shape, job.heightCm, job.gauge)
    self.postMessage({ id, result })
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
  }
}
