// Cloudflare Turnstile: checks that a visitor isn't a program. Usually it just ticks itself.
import { useEffect, useRef } from 'react'

interface Turnstile { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void }
declare global { interface Window { turnstile?: Turnstile } }

let loading: Promise<void> | null = null
const load = () => (loading ??= new Promise<void>((ok, fail) => {
  const s = document.createElement('script')
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
  s.onload = () => ok()
  s.onerror = () => { loading = null; fail(new Error('Turnstile did not load')) }
  document.head.appendChild(s)
}))

export function Human({ sitekey, onToken }: { sitekey: string; onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let id: string | undefined, live = true
    load().then(() => {
      if (live && box.current) id = window.turnstile!.render(box.current, { sitekey, callback: onToken, 'expired-callback': () => onToken(null), 'error-callback': () => onToken(null) })
    }, (e) => console.warn(e))
    return () => { live = false; onToken(null); if (id) window.turnstile?.remove(id) }
  }, [sitekey, onToken])
  return <div ref={box} className="human" />
}
