// Designs: the examples, the ones made in this browser, and turning either
// into a toy you can look at. Made designs are kept in this browser
// (IndexedDB) and, when our server is there, online under their code.

import { useEffect, useMemo, useRef, useState } from 'react'
import { FREE_DAYS, SAMPLE_CODE, useSetting } from './app'
import { exampleById, HERO } from './examples'
import { thaw, type Frozen } from './frozen'
import { patternOnline, readOnline, statusOnline, type OrderStatus } from './online'
import { unpack, type Measured, type Shape } from './pipeline'
import type { Theme } from './colors'
import { buildToy, DEFAULT_GAUGE, type Gauge, type Toy } from './toy'
import type { Job } from './worker'

export interface Design {
  code: string
  name: string
  /** The drawing: black lines on white, cropped square. */
  picture: string
  inches: number
  color: string
  shape: Shape
  made: number
  /** Which roll of the AI's dice this was, so "try again" gives something new. */
  seed: number
  /** What was typed into "What is it?" */
  what?: string
  /** Made with "Try again" after the preview of this design didn't look right. */
  retryOf?: string
  /** Proves the online copy is yours (only in the browser that made it). */
  key?: string
  /** Kept online, so its code opens anywhere. */
  online?: boolean
  /** How far an order has got. */
  status?: OrderStatus
  /** The pattern as it was checked and sold (a finished order). */
  frozen?: Frozen
  /** Colours to start with, by piece (the examples). */
  parts?: Record<string, string>
  labels?: Record<string, string>
}

// --- The worker ---
let worker: Worker | null = null
let next = 1
const waiting = new Map<number, { ok: (v: never) => void; fail: (e: Error) => void }>()

export function run<T>(job: Job): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result: never; error?: string }>) => {
      const w = waiting.get(e.data.id)
      waiting.delete(e.data.id)
      if (e.data.error) w?.fail(new Error(e.data.error))
      else w?.ok(e.data.result)
    }
    worker.onerror = () => {
      for (const w of waiting.values()) w.fail(new Error('The calculator stopped.'))
      waiting.clear()
      worker = null
    }
  }
  return new Promise((ok, fail) => {
    waiting.set(next, { ok, fail })
    worker!.postMessage({ id: next++, job })
  })
}

// --- Keeping designs in this browser ---
function store<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, fail) => {
    const open = indexedDB.open('muni', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('designs', { keyPath: 'code' })
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const r = ask(open.result.transaction('designs', mode).objectStore('designs'))
      r.onsuccess = () => { ok(r.result); open.result.close() }
      r.onerror = () => { fail(r.error); open.result.close() }
    }
  })
}

const fresh = (d: Design) => Date.now() - d.made < FREE_DAYS * 864e5
/** Kept for this visit too, in case the browser won't store anything (private windows). */
const inMemory = new Map<string, Design>()

export async function saveDesign(d: Design): Promise<void> {
  inMemory.set(d.code, d)
  try { await store('readwrite', (s) => s.put(d)) } catch { /* still in memory */ }
}
export async function deleteDesign(code: string): Promise<void> {
  inMemory.delete(code)
  try { await store('readwrite', (s) => s.delete(code)) } catch { /* nothing stored */ }
}
export async function myDesigns(): Promise<Design[]> {
  let all = [...inMemory.values()]
  try { all = await store<Design[]>('readonly', (s) => s.getAll()) } catch { /* memory only */ }
  for (const d of all) if (!fresh(d)) await deleteDesign(d.code)
  return all.filter(fresh).sort((a, b) => b.made - a.made)
}
export async function findDesign(code: string): Promise<Design | null> {
  if (code === SAMPLE_CODE) return exampleDesign(HERO)
  const here = (await myDesigns()).find((d) => d.code === code)
  if (here) {
    if (!here.online) return here
    const now = await statusOnline(code)
    return ordered({ ...here, status: now?.status ?? 'new' }, now?.choices)
  }
  const there = await readOnline(code)
  if (!there) return null
  // Start with what was chosen where it was made.
  try { if (there.choices && !localStorage.getItem(`muni-choices-${code}`)) localStorage.setItem(`muni-choices-${code}`, JSON.stringify(there.choices)) } catch { /* private window */ }
  return ordered({ ...there.design, online: true, status: there.status }, there.choices)
}

/** Once it's ordered, everyone sees what was ordered, whatever was tried out in this browser. Once it's ready, the pattern that was checked. */
async function ordered(d: Design, choices: Choices | undefined): Promise<Design> {
  if (d.status !== 'ordered' && d.status !== 'ready') return d
  try {
    if (choices) localStorage.setItem(`muni-choices-${d.code}`, JSON.stringify(choices))
    else localStorage.removeItem(`muni-choices-${d.code}`)
  } catch { /* private window */ }
  if (d.status !== 'ready') return d
  const text = await patternOnline(d.code)
  return text ? { ...d, frozen: await thaw(text) } : d
}

const loaded = new Map<string, Promise<Design>>()
export function exampleDesign(id: string): Promise<Design> {
  let d = loaded.get(id)
  if (!d) {
    const x = exampleById(id)!
    d = fetch(`/examples/${id}.bin`).then(async (r) => {
      if (!r.ok) throw new Error('missing example')
      return { code: SAMPLE_CODE, name: x.name, picture: `/examples/${id}.png`, inches: x.inches, color: x.color, shape: unpack(await r.arrayBuffer()), made: Date.now(), seed: 0, what: x.what, parts: x.parts, labels: x.labels }
    })
    d.catch(() => loaded.delete(id))
    loaded.set(id, d)
  }
  return d
}

// --- For pages ---
/** What the visitor chose for a design: kept so every page counts the same stitches. */
export interface Choices { inches: number; /** For any piece without a colour of its own. */ color: string; /** Colours by piece. */ parts: Record<string, string>; /** Better names for the pieces, from the drawing. */ labels: Record<string, string>; /** Themes suggested from the drawing. */ themes: Theme[]; /** Their own stitches and rounds in 4 in, or null for our worsted gauge. */ own: { st: number; rows: number } | null }

export function useChoices(key: string, d: Pick<Design, 'inches' | 'color' | 'parts' | 'labels'>): [Choices, (c: Partial<Choices>) => void, Gauge] {
  const [saved, save] = useSetting<Partial<Choices>>(`muni-choices-${key}`, {})
  const now: Choices = { inches: d.inches, color: d.color, own: null, parts: d.parts ?? {}, labels: d.labels ?? {}, themes: [], ...saved }
  const st = now.own?.st, rows = now.own?.rows
  const gauge = useMemo(() => (st && rows ? { stitchWidth: 10.16 / Math.min(40, Math.max(8, st)), rowHeight: 10.16 / Math.min(45, Math.max(8, rows)) } : DEFAULT_GAUGE), [st, rows])
  // Always add to the latest choices: a suggestion that arrives late mustn't undo what was picked meanwhile.
  const latest = useRef(now)
  useEffect(() => { latest.current = now })
  const change = (c: Partial<Choices>) => { latest.current = { ...latest.current, ...c }; save(latest.current) }
  return [now, change, gauge]
}

/** A design by its code or its example id. undefined = still looking, null = not there. */
export function useDesign(key: string, isExample: boolean): Design | null | undefined {
  const [found, setFound] = useState<{ key: string; design: Design | null }>()
  useEffect(() => {
    let live = true
    const ask: Promise<Design | null> = isExample ? exampleDesign(key) : findDesign(key)
    ask.catch(() => null).then((design) => { if (live) setFound({ key, design }) })
    return () => { live = false }
  }, [key, isExample])
  return found?.key === key ? found.design : undefined
}

/** The design worked out at a size. While a new size is being worked out, `toy` is still the old one. */
export function useToy(design: Design | null | undefined, inches: number, gauge: Gauge = DEFAULT_GAUGE): { toy: Toy | null; busy: boolean; failed: boolean } {
  const [state, setState] = useState<{ toy: Toy | null; of: Design | null; failed: boolean; busy: boolean }>({ toy: null, of: null, failed: false, busy: true })
  const shape = design?.shape
  const frozen = design?.frozen
  const sold = useMemo(() => (frozen ? buildToy(frozen.measured, frozen.heightCm, frozen.gauge) : null), [frozen])
  useEffect(() => {
    if (!design || !shape || frozen) return
    let live = true
    setState((s) => ({ ...s, busy: true }))
    // A short wait, so pressing + five times only works it out once.
    const t = setTimeout(() => {
      const cm = inches * 2.54
      run<Measured>({ do: 'measure', shape, heightCm: cm, gauge })
        .then((m) => { if (live) setState({ toy: buildToy(m, cm, gauge), of: design, failed: false, busy: false }) })
        .catch(() => { if (live) setState({ toy: null, of: design, failed: true, busy: false }) })
    }, 150)
    return () => { live = false; clearTimeout(t) }
  }, [design, shape, frozen, inches, gauge])
  if (sold) return { toy: sold, busy: false, failed: false }
  return { toy: state.of === design ? state.toy : null, busy: state.busy || state.of !== design, failed: state.failed }
}
