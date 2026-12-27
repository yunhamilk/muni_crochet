// Talking to our own server (server/api.ts). Everything here may fail, for
// example on a plain copy of the site with no server: callers carry on without.

import type { Answer } from '../../server/api'
import type { Choices, Design } from './designs'
import type { Shape } from './pipeline'

export interface ServerStatus { storage: boolean; ai: boolean; colors: boolean; /** Saved shapes instead of the real AI (only while developing). */ practice?: boolean; turnstile: string | null; perDay: number; left: number }
const NONE: ServerStatus = { storage: false, ai: false, colors: false, turnstile: null, perDay: 10, left: 10 }

let asked: Promise<ServerStatus> | null = null
export function serverStatus(again = false): Promise<ServerStatus> {
  if (!asked || again) asked = fetch('/api/status').then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : NONE)).catch(() => NONE) as Promise<ServerStatus>
  return asked
}

export class ServerError extends Error {
  status: number
  constructor(status: number, why: string) { super(why); this.status = status }
}
async function ask<T>(path: string, init?: RequestInit): Promise<T> {
  return answer(await fetch(`/api/${path}`, init))
}
async function answer<T>(r: Response): Promise<T> {
  const body = r.headers.get('content-type')?.includes('json') ? await r.json() : null
  if (!r.ok || !body) throw new ServerError(r.ok ? 503 : r.status, body?.error ?? 'no server')
  return body as T
}
const send = (method: string, body: unknown, headers = {}) => ({ method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })

export const askColors = (body: unknown) => ask<Answer>('colors', send('POST', body))

/** Tell the AI someone is about to need it. Nothing depends on the answer. */
export const wakeAi = () => { fetch('/api/wake', { method: 'POST' }).catch(() => {}) }

/** A preview didn't work out, and it wasn't the visitor's doing: don't count it. */
export const notCounted = (retry?: Retry) => fetch('/api/failed', send('POST', retry ?? {})).then(() => {}, () => {})

/** Trying a design again: its code, and its key to show it's yours. */
export interface Retry { code: string; key: string }

/**
 * Ask for a 3D shape. Counts as one of the visitor's previews for the day.
 * Answers with the shape, or with an address to wait at, or neither.
 */
export async function startShape(picture: Blob, what: string, seed: number, human: string | null, signal: AbortSignal, retry?: Retry): Promise<{ glb?: ArrayBuffer; wait?: string; direct?: boolean }> {
  const form = new FormData()
  form.append('picture', picture, 'drawing.png')
  form.append('what', what)
  form.append('seed', String(seed))
  if (human) form.append('human', human)
  if (retry) { form.append('retry', retry.code); form.append('key', retry.key) }
  const r = await fetch('/api/shape', { method: 'POST', body: form, signal })
  const type = r.headers.get('content-type') ?? ''
  if (r.ok && type.includes('gltf')) return { glb: await r.arrayBuffer() }
  return answer(r)
}

/** Wait for a 3D shape started by our server. */
export async function waitForShape(address: string, say: (m: string) => void, signal: AbortSignal): Promise<ArrayBuffer> {
  say('In line…')
  const r = await fetch(address, { signal })
  if (!r.ok || !r.body) throw new Error(`waiting failed (${r.status})`)
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (value) text += value
    const lines = text.split('\n')
    text = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const m = JSON.parse(line.slice(6)) as { msg: string; rank?: number; success?: boolean; output?: { error?: string; data?: [{ url?: string } | null] } }
      if (m.msg === 'estimation' && m.rank) say(`In line: ${m.rank} ahead of you`)
      if (m.msg === 'process_starts') say('Building the 3D shape…')
      if (m.msg !== 'process_completed') continue
      reader.cancel().catch(() => {})
      const url = m.output?.data?.[0]?.url
      if (!m.success || !url) throw new Error(m.output?.error ?? 'no shape came back')
      say('Downloading the 3D shape…')
      const glb = await fetch(url, { signal })
      if (!glb.ok) throw new Error(`download failed (${glb.status})`)
      return glb.arrayBuffer()
    }
    if (done) throw new Error('the AI service stopped without an answer')
  }
}

// --- A shape as a short text ---
async function squeeze(bytes: Uint8Array, how: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(how as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer())
}
/** Bytes as zipped text, and back. */
export async function textOf(bytes: Uint8Array): Promise<string> {
  const zipped = await squeeze(bytes, new CompressionStream('gzip'))
  let text = ''
  for (let i = 0; i < zipped.length; i += 0x8000) text += String.fromCharCode(...zipped.subarray(i, i + 0x8000))
  return btoa(text)
}
export const textTo = (text: string) => squeeze(Uint8Array.from(atob(text), (c) => c.charCodeAt(0)), new DecompressionStream('gzip'))
/** Points rounded to 1/60000 of the toy's size, then zipped: about a third of the full size. */
export async function shapeToText(s: Shape): Promise<string> {
  const low = [0, 1, 2].map((j) => s.positions.reduce((a, v, i) => (i % 3 === j ? Math.min(a, v) : a), Infinity))
  const span = s.positions.reduce((a, v, i) => Math.max(a, v - low[i % 3]), 0) || 1
  const head = new TextEncoder().encode(JSON.stringify({ v: s.positions.length, t: s.index.length, low, span, parts: s.parts }))
  const pad = head.length % 2
  const out = new Uint8Array(4 + head.length + pad + (s.positions.length + s.index.length) * 2 + s.faceParts.length)
  new Uint16Array(out.buffer, 0, 2).set([head.length, pad])
  out.set(head, 4)
  let at = 4 + head.length + pad
  new Uint16Array(out.buffer, at, s.positions.length).set(s.positions.map((v, i) => Math.round(((v - low[i % 3]) / span) * 60000)))
  at += s.positions.length * 2
  new Uint16Array(out.buffer, at, s.index.length).set(s.index)
  out.set(s.faceParts, at + s.index.length * 2)
  return textOf(out)
}
export async function textToShape(text: string): Promise<Shape> {
  const { buffer } = await textTo(text)
  const [len, pad] = new Uint16Array(buffer, 0, 2)
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, len))) as { v: number; t: number; low: number[]; span: number; parts: Shape['parts'] }
  let at = 4 + len + pad
  const positions = Float32Array.from(new Uint16Array(buffer, at, h.v), (v, i) => (v / 60000) * h.span + h.low[i % 3])
  at += h.v * 2
  return { positions, index: Uint32Array.from(new Uint16Array(buffer, at, h.t)), faceParts: Int32Array.from(new Uint8Array(buffer, at + h.t * 2, h.t / 3)), parts: h.parts }
}

// --- Designs ---
export type OrderStatus = 'new' | 'ordered' | 'ready'
interface Kept { code: string; made: number; status: OrderStatus; picture: string; meta: { name: string; what?: string; inches: number; color: string; seed: number; retryOf?: string; choices?: Choices; looks?: unknown } }

/** Keep a design online under its code. `key` proves later that it's yours. */
export async function keepOnline(d: Design, key: string): Promise<void> {
  const meta = { name: d.name, what: d.what, inches: d.inches, color: d.color, seed: d.seed, retryOf: d.retryOf }
  await ask('design', send('POST', { code: d.code, key, meta, picture: d.picture, shape: await shapeToText(d.shape) }))
}
export async function readOnline(code: string): Promise<{ design: Design; choices?: Choices; status: OrderStatus } | null> {
  try {
    const k = await ask<Kept>(`design/${code}`)
    const r = await fetch(`/api/design/${code}/shape`)
    if (!r.ok) return null
    const { choices, looks: _, ...meta } = k.meta
    return { design: { ...meta, code, picture: k.picture, made: k.made, shape: await textToShape(await r.text()) }, choices, status: k.status }
  } catch (e) {
    if (e instanceof ServerError && e.status !== 404) console.warn('designs online:', e.message)
    return null
  }
}
export const statusOnline = (code: string): Promise<{ status: OrderStatus; choices?: Choices } | null> => ask<Kept>(`design/${code}`).then((k) => ({ status: k.status, choices: k.meta.choices }), () => null)
/** The pattern of a finished order, as the owner checked it. */
export async function patternOnline(code: string): Promise<string | null> {
  const r = await fetch(`/api/design/${code}/pattern`)
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`pattern ${r.status}`)
  return r.text()
}
export const changeOnline = (code: string, key: string, choices: Choices) => ask(`design/${code}`, send('PATCH', choices, { 'x-design-key': key }))
export const looksOnline = (code: string, key: string, answer: 'yes' | 'no', why: string[]) => ask(`design/${code}/looks`, send('POST', { answer, why }, { 'x-design-key': key }))
/** Ask for the full pattern, free: the owner checks it and emails it. Keeps the page's choices with it. */
export const askForPattern = (code: string, key: string, email: string, choices: Choices) => ask(`design/${code}/request`, send('POST', { email, choices }, { 'x-design-key': key }))
export const deleteOnline = (code: string, key: string) => ask(`design/${code}`, { method: 'DELETE', headers: { 'x-design-key': key } })
