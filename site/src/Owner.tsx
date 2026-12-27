// For the owner only (/owner): today's previews, and room for more. Opens with
// the admin key, so it works from a phone when a notification arrives.

import { useEffect, useState } from 'react'
import { leaveMeOut } from '../../src/analytics'
import type { Limits, Miss, PatternRequest } from '../../server/api'
import { copy, SEND_DAYS } from './app'
import { Link } from './parts'
import { NOT_QUITE } from './tips'

/** What a preview costs on Modal at most, when each visitor comes on their own (docs/launch.md). */
const CENTS = 2.2
const dollars = (previews: number) => `$${((previews * CENTS) / 100).toFixed(2)}`
const KEY = 'muniAdminKey'

export function Owner() {
  const [key, setKey] = useState(() => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } })
  const [now, setNow] = useState<Limits | null>(null)
  const [say, setSay] = useState('')
  const [busy, setBusy] = useState(false)

  const ask = async (change?: object, done = '') => {
    setBusy(true)
    setSay('')
    try {
      const r = await fetch('/api/limits', { method: change ? 'POST' : 'GET', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: change && JSON.stringify(change) })
      const body = r.headers.get('content-type')?.includes('json') ? await r.json() : null
      if (r.ok && body) {
        setNow(body)
        setSay(done)
        leaveMeOut()
        try { localStorage.setItem(KEY, key) } catch { /* private window */ }
      } else setSay({ 403: 'That admin key is wrong.', 429: 'Too many wrong keys today. Try again tomorrow.', 502: "The notification didn't go out. Check ALERT_TOPIC (docs/launch.md).", 503: "The site isn't set up for this yet: it needs its database, ADMIN_KEY and, for notifications, ALERT_TOPIC (docs/launch.md)." }[r.status] ?? `That didn't work (${r.status}).`)
    } catch { setSay("The site didn't answer. Check your connection.") }
    setBusy(false)
  }
  const forget = () => { try { localStorage.removeItem(KEY) } catch { /* nothing kept */ } setKey(''); setNow(null); setSay('') }

  if (!now)
    return (
      <main className="wrap narrow page">
        <h1>Today's previews</h1>
        <form onSubmit={(e) => { e.preventDefault(); ask() }}>
          <label htmlFor="key">Admin key</label>
          <div className="row">
            <input id="key" type="password" autoComplete="current-password" required value={key} onChange={(e) => setKey(e.target.value)} />
            <button className="main" disabled={busy}>Open</button>
          </div>
          <p role="status">{say}</p>
        </form>
      </main>
    )
  const { used, always, extra, perPerson, extraPerson, backup } = now
  const limit = always + extra
  return (
    <main className="wrap narrow page">
      <h1>{used} of {limit} previews used today</h1>
      <p>{used >= limit ? backup ? "New visitors now get Hugging Face's few free tries instead of ours." : 'New visitors are asked to come back tomorrow.' : `${limit - used} left.`} The day starts again at {new Date(new Date().setUTCHours(24, 0, 0, 0)).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} your time.</p>
      <p role="status"><strong>{say}</strong></p>

      <h2>More for today</h2>
      <div className="row">
        <button className="main" disabled={busy} onClick={() => ask({ extra: extra + 50 }, 'Added 50 for today.')}>Add 50 previews</button>
        <button className="second" disabled={busy} onClick={() => ask({ extra: extra + 100 }, 'Added 100 for today.')}>Add 100</button>
        {extra > 0 && <button className="plain" disabled={busy} onClick={() => ask({ extra: 0 }, 'Back to the usual number.')}>Take back today's extra {extra}</button>}
      </div>
      <p className="soft">50 previews cost up to about {dollars(50)} on Modal. It works right away.</p>

      <h2>Every day</h2>
      <div className="row">
        <label htmlFor="always">Previews for everyone together</label>
        <select id="always" value={always} disabled={busy} onChange={(e) => ask({ always: Number(e.target.value) }, 'Saved for every day.')}>
          {[...new Set([always, 25, 40, 50, 100, 150, 200, 300, 500])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} a day, up to {dollars(n * 30)} a month</option>)}
        </select>
      </div>

      <h2>For each person</h2>
      <p>{perPerson + extraPerson} previews today{extraPerson > 0 ? ` (${perPerson} and ${extraPerson} extra)` : ''}. People on the same Wi-Fi share them.</p>
      <div className="row">
        <button className="second" disabled={busy} onClick={() => ask({ extraPerson: extraPerson + 10 }, 'Everyone can make 10 more today.')}>Add 10 for today</button>
        {extraPerson > 0 && <button className="plain" disabled={busy} onClick={() => ask({ extraPerson: 0 }, 'Back to the usual number.')}>Take back</button>}
      </div>

      <Requests adminKey={key} />

      <Misses adminKey={key} />

      <h2>Visitors</h2>
      <p>Visits, previews, copied codes, pattern requests and answers to "Does it look like your drawing?" are on <a href="https://cloud.umami.is">cloud.umami.is</a>. This device isn't counted any more, now that you've opened this page on it.</p>

      <h2>Notifications</h2>
      <div className="row">
        <button className="second" disabled={busy} onClick={() => ask({ test: true }, 'Sent. Look at your phone.')}>Send a test to my phone</button>
        <button className="plain" onClick={forget}>Forget the key on this device</button>
      </div>
    </main>
  )
}

/** The latest previews whose makers said "Not quite", to see what goes wrong. */
function Misses({ adminKey }: { adminKey: string }) {
  const [list, setList] = useState<Miss[] | null>(null)
  useEffect(() => {
    fetch('/api/misses', { headers: { 'x-admin-key': adminKey } }).then((r) => (r.ok ? r.json() : [])).then(setList, () => setList([]))
  }, [adminKey])
  const reason = (w: string) => NOT_QUITE.find((r) => r.why === w)?.what ?? w
  return (
    <>
      <h2>Previews that didn't look right</h2>
      {!list ? <p className="soft">Looking…</p> : !list.length ? <p>None yet.</p> : (
        <ul className="misses">
          {list.map((m) => (
            <li key={m.code}>
              <img src={m.picture} alt="" />
              <div>
                <p><strong>{m.name}</strong> <span className="soft">"{m.what}", {new Date(m.made).toLocaleDateString()}</span></p>
                <p>{m.why.length ? m.why.map(reason).join(', ') : 'No reason ticked'}</p>
                <p className="soft"><Link to={`/design/${m.code}`}>Open {m.code}</Link>
                  {m.again ? <> · Tried again: <Link to={`/design/${m.again.code}`}>{m.again.code}</Link> ({m.again.answer === 'yes' ? 'looked right' : m.again.answer === 'no' ? 'still not quite' : 'no answer'})</> : ' · Not tried again'}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="soft">Designs are deleted after 30 days, so older ones drop off the list.</p>
    </>
  )
}

/** Who is waiting for their pattern. The owner checks it in the studio, emails the PDF, then marks it sent. */
function Requests({ adminKey }: { adminKey: string }) {
  const [list, setList] = useState<PatternRequest[] | null>(null)
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    fetch('/api/requests', { headers: { 'x-admin-key': adminKey } }).then((r) => (r.ok ? r.json() : [])).then(setList, () => setList([]))
  }, [adminKey, turn])
  const sent = async (r: PatternRequest) => {
    if (!confirm(`Sent the pattern to ${r.email}? This deletes their email from the site.`)) return
    await fetch(`/api/requests/${r.code}/sent`, { method: 'POST', headers: { 'x-admin-key': adminKey } })
    setTurn(turn + 1)
  }
  const [opened] = useState(() => Date.now())
  const late = (r: PatternRequest) => opened - r.asked > SEND_DAYS * 864e5
  return (
    <>
      <h2>Pattern requests</h2>
      {!list ? <p className="soft">Looking…</p> : !list.length ? <p>None waiting.</p> : (
        <>
          <p className="soft">For each: open the code in your studio (Customer order), check it and press Ready, save the pattern as a PDF and email it, then press Sent here. We promise it within {SEND_DAYS} days.</p>
          <ul className="misses">
            {list.map((r) => (
              <li key={r.code}>
                <img src={r.picture} alt="" />
                <div>
                  <p><strong>{r.name}</strong> <span className="soft">{r.code}, asked {new Date(r.asked).toLocaleDateString()}{late(r) && <strong> (over {SEND_DAYS} days)</strong>}</span></p>
                  <p>{r.email} <button className="plain" onClick={() => copy(r.email)}>Copy email</button></p>
                  <p className="soft">{r.status === 'ready' ? 'Checked and ready' : 'Waiting for your check'} · <Link to={`/design/${r.code}`}>Open</Link></p>
                  <button className="second" onClick={() => sent(r)}>Sent</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
