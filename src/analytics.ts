// Simple, cookie-free visitor counting with Umami (https://umami.is).
// Only two things are tracked: page views (and so unique visitors) and clicks
// on Etsy links. Everything goes through this file, so swapping the provider
// means changing only this file.
//
// Turned on by setting VITE_UMAMI_WEBSITE_ID when building the site. If it is
// not set (local dev, tests), every function here quietly does nothing.

type Umami = { track: (event?: string, data?: Record<string, string>) => void }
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
  if (enabled) window.umami?.track()
}

/** Count one click on an Etsy link. `where` says which link (e.g. 'header'). */
export function trackEtsyClick(where: string): void {
  if (enabled) window.umami?.track('etsy-click', { where })
}
