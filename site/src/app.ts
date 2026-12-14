// Small shared things: settings, moving between pages, and what the test menu is set to.

import { useState, useSyncExternalStore } from 'react'

import { SHOP_OPEN } from '../../src/config'
export { ETSY_URL, SHOP_OPEN } from '../../src/config'
export const PRICE = '$15'
/** What follows "Guided Pattern" wherever it's mentioned. */
export const WHEN = SHOP_OPEN ? PRICE : 'coming soon'
/** The code shown on Home, which opens our bunny. */
export const SAMPLE_CODE = 'MUNI-7K4P-X9'
/** Where customers find us. (A pattern printed while testing on this Mac still points there.) */
export const SITE = /^(localhost|127\.)/.test(location.hostname) ? 'https://muni-crochet.pages.dev' : location.origin
export const FREE_DAYS = 30
export const PREVIEW_LABEL = '3D preview, not yet crocheted'

/** A value shared by the whole page. */
function shared<T>(start: T) {
  let value = start
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    listen: (l: () => void) => { listeners.add(l) },
    set(next: T) { value = next; for (const l of listeners) l() },
    use: () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => value),
  }
}

// --- Pages ---
const path = shared(location.pathname)
window.addEventListener('popstate', () => path.set(location.pathname))
export const usePath = path.use
export function onPage(tell: () => void) { path.listen(tell) }
export function go(to: string) {
  const [page, hash] = to.split('#')
  if (page && page !== location.pathname) {
    history.pushState(null, '', to)
    path.set(page)
    window.scrollTo(0, 0)
  }
  if (hash) {
    // The page may still be loading its design.
    const began = Date.now()
    const look = () => {
      const el = document.getElementById(hash)
      // Pictures above can still push it down for a moment, so look again until it stays put.
      if (el && Math.abs(el.getBoundingClientRect().top) > 2) el.scrollIntoView({ behavior: 'instant' })
      if (!touched && Date.now() - began < (el ? 1200 : 6000)) setTimeout(look, 80)
    }
    let touched = false
    for (const what of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(what, () => { touched = true }, { once: true, passive: true })
    setTimeout(look, 30)
  }
}

/** Show the how-to figures (accepted for launch by the owner, 2026-12-13). False = the steps in words only. */
export const SHOW_FIGURES = true

// --- Small settings kept in this browser ---
export function useSetting<T>(key: string, start: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? start } catch { return start }
  })
  return [value, (v) => {
    setValue(v)
    try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* private window: just for now */ }
  }]
}

// --- The test menu: what the parts that aren't built yet should pretend ---
export interface Pretend {
  ai: 'real' | 'limit' | 'toomany' | 'off' | 'messy'
  design: 'preview' | 'waiting' | 'ordered' | 'ready'
}
export const pretend = shared<Pretend>({ ai: 'real', design: 'preview' })
export const TEST_MENU = import.meta.env.DEV || import.meta.env.VITE_TEST_MENU === '1'

/** A new design code. No O, 0, I or 1, which are easy to mix up. */
export function newCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const r = crypto.getRandomValues(new Uint8Array(6))
  return tidyCode(Array.from(r, (n) => letters[n % 32]).join(''))
}
/** A long secret that proves a design is yours. It never leaves your browser and our server. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (n) => n.toString(16).padStart(2, '0')).join('')

/** "muni7k4px9" and "MUNI-7K4P-X9" are the same code. */
export function tidyCode(text: string): string {
  const s = text.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MUNI/, '')
  return `MUNI-${s.slice(0, 4)}-${s.slice(4, 6)}`
}

export function deleteDate(made: number): string {
  return new Date(made + FREE_DAYS * 864e5).toLocaleDateString('en-US', { day: 'numeric', month: 'long' })
}

export async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true } catch { return false }
}
