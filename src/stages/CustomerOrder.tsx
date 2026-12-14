// Open a customer's design by its code, as sent with their Etsy order.

import { useState } from 'react'
import { freeze, type Frozen } from '../../site/src/frozen'
import { textToShape } from '../../site/src/online'
import { yarnName } from '../../site/src/colors'
import type { Choices } from '../../site/src/designs'
import { tidyCode } from '../../site/src/app'
import type { MeshData } from '../lib/slice'

export interface Order { code: string; name: string; status: string; made: number; choices: Partial<Choices>; inches: number; picture: string; mesh: MeshData; place: 'live' | 'mac' }
const PLACES = { live: ['/live-api', 'https://muni-crochet.pages.dev'], mac: ['/mac-api', 'http://localhost:5180'] } as const

export function CustomerOrder({ order, onOpen, onChange, checked }: {
  /** The order that's open. The studio remembers it while you look at the other steps. */
  order: Order | null; onOpen: (o: Order) => void; onChange: (o: Order) => void
  /** The pattern the studio shows for it now: pressing Ready sends exactly this. */
  checked: Frozen | null
}) {
  const [text, setText] = useState('')
  const [place, setPlace] = useState<keyof typeof PLACES>(order?.place ?? 'live')
  const [say, setSay] = useState('')
  const [key, setKey] = useState(() => localStorage.getItem('muniAdminKey') ?? '')
  const [api, site] = PLACES[place]

  const open = async () => {
    setSay('Opening…')
    try {
      const code = tidyCode(text)
      const r = await fetch(`${api}/design/${code}`)
      if (!r.headers.get('content-type')?.includes('json')) throw new Error("The customer site didn't answer. Is it running, with its storage set up?")
      const d = await r.json()
      if (!r.ok) throw new Error(r.status === 404 ? 'No design has that code (or it was deleted after 30 days).' : `The site said: ${d.error}`)
      const shape = await textToShape(await (await fetch(`${api}/design/${code}/shape`)).text())
      const o: Order = { code, name: d.meta.name, status: d.status, made: d.made, choices: d.meta.choices ?? {}, inches: d.meta.choices?.inches ?? d.meta.inches, picture: d.picture, mesh: { positions: shape.positions, index: shape.index }, place }
      onOpen(o)
      setSay('')
    } catch (e) {
      setSay(e instanceof Error ? e.message : String(e))
    }
  }
  const mark = async (status: string) => {
    if (!order) return
    if (status === 'ready') {
      if (!checked) return setSay("There's no pattern to send yet. Look at the Pattern step: it needs to be finished, with \"Simple rounds\" ticked.")
      if (order.status === 'ready' && !confirm('The customer already has this pattern. Replace it with the one in the studio now?')) return
    }
    localStorage.setItem('muniAdminKey', key)
    setSay('Saving…')
    const pattern = status === 'ready' ? await freeze(checked!) : undefined
    const r = await fetch(`${api}/order/${order.code}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-key': key }, body: JSON.stringify({ status, pattern }) })
    if (r.ok) { onChange({ ...order, status }); setSay(status === 'ready' ? 'Saved. The customer now has exactly the pattern you see in the studio.' : 'Saved.') }
    else setSay(r.status === 403 ? 'That admin key is wrong.' : r.status === 503 ? 'ADMIN_KEY is not set on the site yet (docs/launch.md).' : `It didn't work (${r.status}).`)
  }
  const colors = Object.entries(order?.choices.parts ?? {})
  return (
    <details className="customer-order" open={!!order}>
      <summary><strong>Open a customer's order</strong></summary>
      <div className="row">
        <input value={text} placeholder="MUNI-" aria-label="Design code" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') open() }} />
        <select value={place} aria-label="Where" onChange={(e) => setPlace(e.target.value as keyof typeof PLACES)}><option value="live">from the live site</option><option value="mac">from this Mac (testing)</option></select>
        <button className="primary" onClick={open}>Open</button>
      </div>
      {say && <p role="status">{say}</p>}
      {order && (
        <>
          <p><strong>{order.name}</strong> · {order.inches} in tall · {order.choices.own ? `own gauge: ${order.choices.own.st} sc × ${order.choices.own.rows} rounds in 4 in` : 'worsted, 3.5 mm'} · made {new Date(order.made).toLocaleDateString('en-US')} · status: <strong>{order.status}</strong></p>
          {colors.length > 0 && <p className="small">Colours: {colors.map(([p, c]) => `${order.choices.labels?.[p] ?? p} ${yarnName(c)}`).join(', ')}</p>}
          <ol className="small">
            <li>Payment in: press "Ordered", so the design is kept for good.</li>
            <li>Check the model and read every round (Review and Pattern; simple rounds are switched on).</li>
            <li>All good: press "Ready". That saves the pattern exactly as it is in the studio now, and opens it and Follow Along for the customer.</li>
            <li><a href={`${site}/pattern/${order.code}`} target="_blank" rel="noreferrer">Open the pattern</a>, save it as a PDF, and send it on Etsy.</li>
          </ol>
          <div className="row">
            <input type="password" value={key} placeholder="Admin key" aria-label="Admin key" onChange={(e) => setKey(e.target.value)} />
            <button onClick={() => mark('ordered')}>Ordered</button>
            <button className="primary" onClick={() => mark('ready')}>Ready</button>
          </div>
        </>
      )}
    </details>
  )
}
