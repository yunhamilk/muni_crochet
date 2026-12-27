// Simple, cookie-free visitor counting with Umami (https://umami.is).
// Tracked: page views (and so unique visitors), the steps from a drawing to
// Etsy (see Step), and whether the preview looked like the drawing (see trackLooks). Never a design code, a drawing or what it was called. Everything goes through this file, so swapping the provider
// means changing only this file.
//
// Turned on by setting VITE_UMAMI_WEBSITE_ID when building the site. If it is
// not set (local dev, tests), every function here quietly does nothing.

type Umami = { track: (event?: (props: Record<string, unknown>) => Record<string, unknown>) => void }
declare global {
  interface Window { umami?: Umami }
}

const websiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID as string | undefined
const scriptUrl = (import.meta.env.VITE_UMAMI_SCRIPT_URL as string | undefined) || 'https://cloud.umami.is/script.js'

let enabled = false

/**
 * Load the Umami script and count this visit. Call once at startup.
 * Pass `skip: true` for pages that should not be counted (the ?demo= recording pages).
 */
export function initAnalytics({ skip = false } = {}): void {
  if (enabled || skip || !websiteId || typeof document === 'undefined') return
  enabled = true
  const s = document.createElement('script')
  s.defer = true
  s.src = scriptUrl
  s.dataset.websiteId = websiteId
  // We count the page view ourselves (below), so the URL never leaks state.
  s.dataset.autoTrack = 'false'
  s.onload = () => trackPageview()
  document.head.appendChild(s)
}

/** Count one page view. Umami works out unique visitors from these. */
export function trackPageview(): void {
  if (enabled) window.umami?.track((props) => ({ ...props, url: publicPath() + campaign() }))
}

/** Which of our own links someone came by (?utm_source=tiktok), and nothing else from the address. */
export function campaign(search = typeof location === 'undefined' ? '' : location.search): string {
  const kept = [...new URLSearchParams(search)].filter(([k]) => /^utm_(source|medium|campaign|content)$/.test(k)).map(([k, v]) => [k, v.slice(0, 60)])
  return kept.length ? `?${new URLSearchParams(kept)}` : ''
}

/** The page's address without anything private: /design/MUNI-7K4P-X9 counts as /design. */
export function publicPath(path = location.pathname): string {
  return /^\/(design|follow|pattern)\/muni/i.test(path) ? `/${path.split('/')[1]}` : path
}

/** The way from looking to buying, in order. */
export type Step = 'drawing-added' | 'preview-asked' | 'preview-made' | 'preview-failed' | 'code-copied' | 'etsy-click'
export function trackStep(name: Step, data: Record<string, string> = {}): void {
  track(name, data)
}

/** "Does it look like your drawing?": the answer, and for "Not quite" each reason ticked. */
export type Why = 'missing' | 'stuck' | 'proportions' | 'different'
export function trackLooks(answer: 'yes' | 'no' | Why): void {
  if (answer === 'yes' || answer === 'no') track(answer === 'yes' ? 'looks-right' : 'looks-wrong')
  else track('looks-wrong-why', { why: answer })
}

function track(name: string, data: Record<string, string> = {}): void {
  if (enabled) window.umami?.track((props) => ({ ...props, url: publicPath(), name, data }))
}

/** Don't count visits from this browser (the owner's). Umami looks for this setting itself. */
export function leaveMeOut(): void {
  try { localStorage.setItem('umami.disabled', '1') } catch { /* private window */ }
}

/** Count one click on an Etsy link. `where` says which link (e.g. 'header'). */
export function trackEtsyClick(where: string): void {
  trackStep('etsy-click', { where })
}
