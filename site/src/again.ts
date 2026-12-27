// "Try again with this drawing": from a design whose preview didn't look right (Design.tsx) back to
// the upload box (Upload.tsx), with the drawing and its words already filled in.

import type { Why } from '../../src/analytics'
import { go } from './app'
import type { Design } from './designs'

export type Again = { from: Design; why: Why[]; free: boolean }
let coming: Again | null = null

export function tryAgain(from: Design, why: Why[], free: boolean) {
  coming = { from, why, free }
  go('/#upload')
}
/** For the upload box, once: the design on its way back, if there is one. */
export function takeAgain(): Again | null {
  const a = coming
  // After this render, so React's second trial render in development still sees it.
  queueMicrotask(() => { if (coming === a) coming = null })
  return a
}

const retried = (code: string) => `muniRetried:${code}`
export function usedFreeRetry(code: string) {
  try { localStorage.setItem(retried(code), '1') } catch { /* private window */ }
}
/** Whether this design's one free try again is still to come (the server has the last word). */
export function freeRetryLeft(d: Design): boolean {
  try { return !!(d.online && d.key && !d.retryOf && !localStorage.getItem(retried(d.code))) } catch { return false }
}
