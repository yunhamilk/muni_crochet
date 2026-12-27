/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanThemes, handle, type Db, type Env } from './api'

function database(): Db {
  const sqlite = new DatabaseSync(':memory:')
  return { prepare: (sql) => ({ bind: (...v) => {
    const named = Object.fromEntries(v.map((x, i) => [`?${i + 1}`, x as string | number]))
    const q = sqlite.prepare(sql)
    return {
      first: async <T>() => ((v.length ? q.get(named) : q.get()) as T | undefined) ?? null,
      all: async <T>() => ({ results: (v.length ? q.all(named) : q.all()) as T[] }),
      run: async () => (v.length ? q.run(named) : q.run()),
    }
  } }) }
}
// The server remembers that it made its tables, so every test shares one database and uses its own visitor.
const DB = database()
const call = (env: Env, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  handle(new Request(`https://muni.test/api/${path}`, { method, headers: { 'cf-connecting-ip': '1.1.1.1', ...headers }, body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) }), env)
const drawing = () => { const f = new FormData(); f.append('picture', new Blob(['x'], { type: 'image/png' })); f.append('what', 'a bunny'); return f }
afterEach(() => { vi.unstubAllGlobals() })

describe('previews per person', () => {
  it('lets one person make 10 a day, even all at once, and someone else start fresh', async () => {
    const env: Env = { DB }
    const answers = await Promise.all(Array.from({ length: 14 }, () => call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '2.2.2.2' })))
    expect(answers.filter((r) => r.status === 200)).toHaveLength(10)
    expect(answers.filter((r) => r.status === 429)).toHaveLength(4)
    expect((await call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '3.3.3.3' })).status).toBe(200)
    expect(await (await call(env, 'GET', 'status', undefined, { 'cf-connecting-ip': '2.2.2.2' })).json()).toMatchObject({ left: 0, perDay: 10 })
  })
  it('counts one home once, however many IPv6 addresses it uses', async () => {
    const env: Env = { DB, LIMIT_PREVIEWS: '2' }
    const from = (end: string) => call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': `2001:db8:1:2:${end}` })
    expect([(await from('a::1')).status, (await from('b::2')).status, (await from('c::3')).status]).toEqual([200, 200, 429])
  })
  it('still limits without a database', async () => {
    const env: Env = { LIMIT_PREVIEWS: '1' }
    expect((await call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '4.4.4.4' })).status).toBe(200)
    expect((await call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '4.4.4.4' })).status).toBe(429)
  })
  it('uses the token on Hugging Face, never shows it, and steps back when the shared limit is reached', async () => {
    const seen: string[] = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      seen.push(new Headers(init.headers).get('authorization') ?? '')
      return url.endsWith('/upload') ? Response.json(['/tmp/x.png']) : Response.json({ event_id: 'abc' })
    })
    const env: Env = { DB, HF_TOKEN: 'hf_secret', LIMIT_ALL: '1' }
    const first = await (await call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '5.5.5.5' })).text()
    expect(first).toContain('/queue/data?session_hash=')
    expect(first).not.toContain('hf_secret')
    expect(seen).toEqual(['Bearer hf_secret', 'Bearer hf_secret'])
    expect(await (await call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '5.5.5.5' })).json()).toEqual({ direct: true })
  })
  it('makes the shape on our own AI first, and falls back to Hugging Face', async () => {
    const env: Env = { DB, MODAL_URL: 'https://ai.test/', MODAL_KEY: 'wk', MODAL_SECRET: 'ws-secret', HF_TOKEN: 'hf_secret', LIMIT_ALL: '1000' }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let up = true
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.startsWith('https://ai.test/')) {
        expect(new Headers(init.headers).get('modal-secret')).toBe('ws-secret')
        return up ? new Response('glTF', { headers: { 'content-type': 'model/gltf-binary' } }) : new Response('over budget', { status: 500 })
      }
      return url.endsWith('/upload') ? Response.json(['/tmp/x.png']) : Response.json({ event_id: 'abc' })
    })
    const ask = () => call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '8.8.8.8' })
    const made = await ask()
    expect(made.headers.get('content-type')).toBe('model/gltf-binary')
    expect(await made.text()).toBe('glTF')
    expect(await (await call(env, 'POST', 'wake', undefined, { 'cf-connecting-ip': '8.8.8.8' })).json()).toEqual({ awake: true })
    up = false
    expect(await (await ask()).json()).toHaveProperty('wait')
    // Without the backup (the beta): say it's down, and don't count it.
    const alone = { ...env, HF_TOKEN: undefined }
    const left = async () => ((await (await call(alone, 'GET', 'status', undefined, { 'cf-connecting-ip': '8.8.8.8' })).json()) as { left: number }).left
    const before = await left()
    const down = await call(alone, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '8.8.8.8' })
    expect([down.status, await down.json()]).toEqual([503, { error: 'down' }])
    expect(await left()).toBe(before)
  })
  it('only wakes the AI so many times, and not for other websites', async () => {
    vi.stubGlobal('fetch', async () => Response.json({}))
    const env: Env = { DB, MODAL_URL: 'https://ai.test', MODAL_KEY: 'a', MODAL_SECRET: 'b', LIMIT_ALL: '1000' }
    const wake = async () => ((await (await call(env, 'POST', 'wake', undefined, { 'cf-connecting-ip': '9.9.9.9' })).json()) as { awake: boolean }).awake
    const all = []
    for (let i = 0; i < 12; i++) all.push(await wake())
    expect(all.filter(Boolean)).toHaveLength(10)
    expect((await call(env, 'POST', 'wake', undefined, { origin: 'https://evil.test' })).status).toBe(403)
  })
  it('warns the owner once before previews run out and once when they do, and lets them add more at once', async () => {
    const DB = database()
    const tell: { title: string; topic: string }[] = []
    let phone = false
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url.startsWith('https://ntfy.sh')) {
        if (!phone) { phone = true; return new Response('busy', { status: 429 }) }
        tell.push(JSON.parse(String(init.body)))
        return Response.json({})
      }
      return new Response('glTF', { headers: { 'content-type': 'model/gltf-binary' } })
    })
    const env: Env = { DB, MODAL_URL: 'https://ai.test', MODAL_KEY: 'a', MODAL_SECRET: 'b', LIMIT_ALL: '10', LIMIT_PREVIEWS: '2', ADMIN_KEY: 'a long password', ALERT_TOPIC: 'secret-channel' }
    // This database is new, and the server only makes its tables once.
    await DB.prepare('CREATE TABLE uses (who TEXT, day TEXT, n INTEGER, PRIMARY KEY (who, day))').bind().run()
    let person = 0
    const make = async () => (await call(env, 'POST', 'shape', drawing(), { 'cf-connecting-ip': `10.0.0.${person++}` })).headers.get('content-type')
    const limits = (body?: unknown, key = 'a long password') => call(env, body ? 'POST' : 'GET', 'limits', body, { 'x-admin-key': key })
    for (let i = 0; i < 8; i++) await make()
    expect(tell).toHaveLength(0) // the first try didn't get through...
    await make()
    expect(tell.map((t) => t.title)).toEqual(['9 of 10 previews used today']) // ...so the next preview sent it
    await make()
    expect(await make()).toBe('application/json')
    await make()
    expect(tell.map((t) => t.title)).toEqual(['9 of 10 previews used today', 'All 10 previews are used up'])
    expect(tell[0].topic).toBe('secret-channel')

    expect((await limits({ extra: 50 }, 'guess')).status).toBe(403)
    expect((await limits({ extra: 999999 })).status).toBe(400)
    expect(await (await limits({ extra: 5 })).json()).toEqual({ used: 10, always: 10, extra: 5, perPerson: 2, extraPerson: 0, backup: false })
    expect(await make()).toBe('model/gltf-binary')
    expect(await (await limits({ always: 20, extra: 0, extraPerson: 10 })).json()).toMatchObject({ always: 20, extra: 0 })
    expect(await (await call(env, 'GET', 'status')).json()).toMatchObject({ perDay: 12 })
  })
  it("doesn't count a preview that failed on our side, up to 5 a day", async () => {
    const from = { 'cf-connecting-ip': '11.1.1.1' }
    const env: Env = { DB, LIMIT_PREVIEWS: '1' }
    for (let i = 0; i < 5; i++) {
      expect((await call(env, 'POST', 'shape', drawing(), from)).status).toBe(200)
      expect(await (await call(env, 'POST', 'failed', undefined, from)).json()).toEqual({ returned: true })
    }
    expect((await call(env, 'POST', 'shape', drawing(), from)).status).toBe(200)
    expect(await (await call(env, 'POST', 'failed', undefined, from)).json()).toEqual({ returned: false })
    expect((await call(env, 'POST', 'shape', drawing(), from)).status).toBe(429)
  })
  it('turns away other websites, and programs when the human check is on', async () => {
    expect((await call({ DB }, 'POST', 'shape', drawing(), { origin: 'https://evil.test' })).status).toBe(403)
    vi.stubGlobal('fetch', async () => Response.json({ success: false }))
    expect((await call({ DB, TURNSTILE_SECRET: 's', TURNSTILE_SITE_KEY: 'k' }, 'POST', 'shape', drawing(), { 'cf-connecting-ip': '6.6.6.6' })).status).toBe(403)
  })
})

describe('designs', () => {
  const design = { code: 'MUNI-ABCD-23', key: 'k'.repeat(40), meta: { name: 'Owl' }, picture: 'data:image/png;base64,xx', shape: 'c2hhcGU=' }
  it('opens by code, and only its maker can change or delete it', async () => {
    const env: Env = { DB, ADMIN_KEY: 'a long password' }
    expect((await call(env, 'POST', 'design', design)).status).toBe(200)
    expect((await call(env, 'POST', 'design', design)).status).toBe(409)
    expect(await (await call(env, 'GET', 'design/MUNI-ABCD-23')).json()).toMatchObject({ status: 'new', meta: { name: 'Owl' } })
    expect(await (await call(env, 'GET', 'design/MUNI-ABCD-23/shape')).text()).toBe('c2hhcGU=')
    expect((await call(env, 'PATCH', 'design/MUNI-ABCD-23', { inches: 5 }, { 'x-design-key': 'wrong' })).status).toBe(403)
    expect((await call(env, 'PATCH', 'design/MUNI-ABCD-23', { inches: 5 }, { 'x-design-key': design.key })).status).toBe(200)
    expect((await call(env, 'POST', 'order/MUNI-ABCD-23', { status: 'ready' }, { 'x-admin-key': 'guess' })).status).toBe(403)
    expect((await call(env, 'POST', 'order/MUNI-ABCD-23', { status: 'ready' }, { 'x-admin-key': 'a long password' })).status).toBe(200)
    // Being made: the order can't change under the owner's hands.
    expect((await call(env, 'PATCH', 'design/MUNI-ABCD-23', { inches: 6 }, { 'x-design-key': design.key })).status).toBe(409)
    expect(await (await call(env, 'GET', 'design/MUNI-ABCD-23')).json()).toMatchObject({ status: 'ready', meta: { choices: { inches: 5 } } })
    expect((await call(env, 'DELETE', 'design/MUNI-ABCD-23', undefined, { 'x-design-key': design.key })).status).toBe(200)
    expect((await call(env, 'GET', 'design/MUNI-ABCD-23')).status).toBe(404)
  })
  it('keeps the pattern as it was checked, and shows it only once the order is ready', async () => {
    const env: Env = { DB, ADMIN_KEY: 'a long password' }, admin = { 'x-admin-key': 'a long password' }, at = 'design/MUNI-PTRN-22'
    expect((await call(env, 'POST', 'design', { ...design, code: 'MUNI-PTRN-22' })).status).toBe(200)
    expect((await call(env, 'GET', `${at}/pattern`)).status).toBe(404)
    expect((await call(env, 'POST', 'order/MUNI-PTRN-22', { status: 'ready', pattern: 'mine' }, { 'x-admin-key': 'guess' })).status).toBe(403)
    expect((await call(env, 'POST', 'order/MUNI-PTRN-22', { status: 'ready', pattern: 'checked' }, admin)).status).toBe(200)
    expect(await (await call(env, 'GET', `${at}/pattern`)).text()).toBe('checked')
    // Taken back for changes: hidden again until the next Ready.
    expect((await call(env, 'POST', 'order/MUNI-PTRN-22', { status: 'ordered' }, admin)).status).toBe(200)
    expect((await call(env, 'GET', `${at}/pattern`)).status).toBe(404)
    expect((await call(env, 'DELETE', at, undefined, { 'x-design-key': design.key })).status).toBe(200)
    expect((await call(env, 'GET', `${at}/pattern`)).status).toBe(404)
  })
  it('keeps "does it look like your drawing?" for the owner, and gives its maker one free try again', async () => {
    const env: Env = { DB, ADMIN_KEY: 'a long password', LIMIT_PREVIEWS: '1' }, mine = { 'x-design-key': design.key }, from = { 'cf-connecting-ip': '12.1.1.1' }
    const at = 'design/MUNI-LKS2-22'
    expect((await call(env, 'POST', 'design', { ...design, code: 'MUNI-LKS2-22', meta: { name: 'Owl', what: 'a round owl' } }, from)).status).toBe(200)
    expect((await call(env, 'POST', `${at}/looks`, { answer: 'no', why: ['missing'] }, { 'x-design-key': 'wrong' })).status).toBe(403)
    expect((await call(env, 'POST', `${at}/looks`, { answer: 'maybe' }, mine)).status).toBe(400)
    const again = (key = design.key) => { const f = drawing(); f.append('retry', 'MUNI-LKS2-22'); f.append('key', key); return call(env, 'POST', 'shape', f, from) }
    // Not free until its maker has said it doesn't look right.
    expect((await call(env, 'POST', 'shape', drawing(), from)).status).toBe(200)
    expect((await again()).status).toBe(429)
    expect((await call(env, 'POST', `${at}/looks`, { answer: 'no', why: ['missing', 'made up', 'stuck'] }, mine)).status).toBe(200)
    expect((await again('k'.repeat(39) + 'x')).status).toBe(429)
    expect((await again()).status).toBe(200)
    expect((await again()).status).toBe(429)
    expect((await call(env, 'POST', 'design', { ...design, code: 'MUNI-LKS3-22', meta: { name: 'Owl', retryOf: 'MUNI-LKS2-22' } }, from)).status).toBe(200)
    // The free try's own design doesn't get another one.
    expect((await call(env, 'POST', 'design/MUNI-LKS3-22/looks', { answer: 'no' }, mine)).status).toBe(200)
    const again3 = drawing(); again3.append('retry', 'MUNI-LKS3-22'); again3.append('key', design.key)
    expect((await call(env, 'POST', 'shape', again3, from)).status).toBe(429)
    expect((await call(env, 'POST', 'design/MUNI-LKS3-22/looks', { answer: 'yes', why: ['stuck'] }, mine)).status).toBe(200)

    expect((await call(env, 'GET', 'misses', undefined, { 'x-admin-key': 'guess' })).status).toBe(403)
    const list = (await (await call(env, 'GET', 'misses', undefined, { 'x-admin-key': 'a long password' })).json()) as { code: string }[]
    expect(list.find((m) => m.code === 'MUNI-LKS2-22')).toEqual({ code: 'MUNI-LKS2-22', made: expect.any(Number), name: 'Owl', what: 'a round owl', why: ['missing', 'stuck'], picture: design.picture, again: { code: 'MUNI-LKS3-22', answer: 'yes' } })
    expect(list.find((m) => m.code === 'MUNI-LKS3-22')).toBeUndefined()
  })
  it('takes a request for the full pattern, tells the owner, and forgets the email once it is sent', async () => {
    const tell: string[] = []
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { tell.push(String(init.body)); return Response.json({}) })
    const env: Env = { DB, ADMIN_KEY: 'a long password', ALERT_TOPIC: 'secret-channel' }, mine = { 'x-design-key': design.key }, admin = { 'x-admin-key': 'a long password' }
    const from = { 'cf-connecting-ip': '13.1.1.1' }
    expect((await call(env, 'POST', 'design', { ...design, code: 'MUNI-RQST-22', meta: { name: 'Owl' } }, from)).status).toBe(200)
    expect((await call(env, 'POST', 'design/MUNI-RQST-22/request', { email: 'me@example.com' }, { 'x-design-key': 'wrong' })).status).toBe(403)
    expect((await call(env, 'POST', 'design/MUNI-RQST-22/request', { email: 'not an email' }, mine)).status).toBe(400)
    expect((await call(env, 'POST', 'design/MUNI-RQST-22/request', { email: ' me@example.com ', choices: { inches: 6 } }, mine)).status).toBe(200)
    expect((await call(env, 'POST', 'design/MUNI-RQST-22/request', { email: 'me@example.com' }, mine)).status).toBe(409)
    expect(await (await call(env, 'GET', 'design/MUNI-RQST-22')).json()).toMatchObject({ status: 'ordered', meta: { choices: { inches: 6 } } })
    expect(tell.join()).toContain('New pattern request')
    expect(tell.join()).not.toContain('example.com')

    expect((await call(env, 'GET', 'requests', undefined, { 'x-admin-key': 'guess' })).status).toBe(403)
    const list = (await (await call(env, 'GET', 'requests', undefined, admin)).json()) as { code: string }[]
    expect(list.find((r) => r.code === 'MUNI-RQST-22')).toEqual({ code: 'MUNI-RQST-22', email: 'me@example.com', asked: expect.any(Number), status: 'ordered', name: 'Owl', picture: design.picture })
    expect((await call(env, 'POST', 'requests/MUNI-RQST-22/sent', undefined, admin)).status).toBe(200)
    const after = (await (await call(env, 'GET', 'requests', undefined, admin)).json()) as { code: string }[]
    expect(after.find((r) => r.code === 'MUNI-RQST-22')).toBeUndefined()
  })
  it('refuses odd codes and says so plainly without storage', async () => {
    expect((await call({ DB }, 'POST', 'design', { ...design, code: 'MUNI-O0I1-XX' })).status).toBe(400)
    expect((await call({}, 'POST', 'design', design)).status).toBe(503)
  })
  it('stops someone guessing codes', async () => {
    let last = 0
    for (let i = 0; i < 45; i++) last = (await call({ DB }, 'GET', 'design/MUNI-ZZZZ-ZZ', undefined, { 'cf-connecting-ip': '7.7.7.7' })).status
    expect(last).toBe(429)
  })
})

describe('colour themes from Gemini', () => {
  const good = { parts: [{ id: 'p1', label: 'body' }, { id: 'p2', label: 'WING <b>' }], themes: [{ name: 'Barn owl', colors: [{ id: 'p1', yarn: 'cream' }, { id: 'p2', yarn: 'caramel' }] }, { name: 'Half done', colors: [{ id: 'p1', yarn: 'cream' }] }, { name: 'Made up', colors: [{ id: 'p1', yarn: 'nope' }, { id: 'p2', yarn: 'cream' }] }] }
  it('keeps only whole themes with yarns we have, wherever the answer sits', () => {
    const wrapped = { id: 'x', outputs: [{ type: 'thought' }, { type: 'text', text: JSON.stringify(good) }] }
    expect(cleanThemes(wrapped, ['p1', 'p2'], ['cream', 'caramel'])).toEqual({ labels: { p1: 'Body', p2: 'Wing b' }, themes: [{ name: 'Barn owl', yarns: { p1: 'cream', p2: 'caramel' } }] })
    expect(cleanThemes({ outputs: [{ text: 'sorry' }] }, ['p1'], ['cream'])).toBeNull()
  })
  it('steps back without a key, and hides the key when Gemini fails', async () => {
    const ask = { what: 'owl', drawing: 'data:image/jpeg;base64,aa', map: 'data:image/jpeg;base64,aa', parts: [{ id: 'p1', guess: 'Body', where: 'middle', share: 1 }], yarns: [{ id: 'cream', name: 'Cream', hex: '#fff' }] }
    expect((await call({ DB }, 'POST', 'colors', ask)).status).toBe(503)
    vi.stubGlobal('fetch', async () => new Response('bad key secret-key', { status: 400 }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await call({ DB, GEMINI_API_KEY: 'secret-key' }, 'POST', 'colors', ask)
    expect(r.status).toBe(502)
    expect(await r.text()).not.toContain('secret')
  })
})
