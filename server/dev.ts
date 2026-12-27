// While developing, answer /api inside Vite, the way Cloudflare does on the
// live site. Settings come from .dev.vars (see .dev.vars.example) and the
// database is a file, .data/dev.sqlite.
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import type { Plugin } from 'vite'
import type { Db, Env } from './api.ts'

const NAMES = ['MODAL_URL', 'MODAL_KEY', 'MODAL_SECRET', 'HF_TOKEN', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'ADMIN_KEY', 'TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET', 'LIMIT_PREVIEWS', 'LIMIT_ALL', 'LIMIT_COLORS', 'LIMIT_ALL_COLORS', 'HF_SPACE', 'PRACTICE_AI', 'ALERT_TOPIC', 'ALERT_TOKEN']

function settings(): Record<string, string> {
  const typed = Object.fromEntries(NAMES.filter((n) => process.env[n]).map((n) => [n, process.env[n]!]))
  if (!existsSync('.dev.vars')) return typed
  return { ...typed, ...Object.fromEntries(readFileSync('.dev.vars', 'utf8').split('\n').map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/)).filter((m): m is RegExpMatchArray => !!m && !!m[2]).map((m) => [m[1], m[2]])) }
}

function database(): Db {
  mkdirSync('.data', { recursive: true })
  const sqlite = new DatabaseSync('.data/dev.sqlite')
  return {
    prepare: (sql) => ({
      bind: (...v) => {
        // D1 numbers its blanks ?1, ?2; node:sqlite wants them by name.
        const named = Object.fromEntries(v.map((x, i) => [`?${i + 1}`, x as string | number]))
        const s = sqlite.prepare(sql)
        return {
          first: async <T>() => ((v.length ? s.get(named) : s.get()) as T | undefined) ?? null,
          all: async <T>() => ({ results: (v.length ? s.all(named) : s.all()) as T[] }),
          run: async () => (v.length ? s.run(named) : s.run()),
        }
      },
    }),
  }
}

/**
 * Practice mode (`npm run practice`): plays the part of Hugging Face with the
 * models in site/example-models, so everything can be tried without AI time.
 */
const jobs = new Map<string, string>()
function practice(url: URL, body: Buffer, res: ServerResponse) {
  const models = readdirSync('site/example-models').filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4))
  const path = url.pathname.slice('/api/practice'.length)
  const answer = (x: unknown) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(x)) }
  if (path === '/upload') return answer(['practice.png'])
  if (path === '/queue/join') {
    const b = JSON.parse(body.toString()) as { data: [unknown, string]; session_hash: string }
    jobs.set(b.session_hash, models.find((m) => b.data[1].toLowerCase().includes(m)) ?? models[Math.floor(Math.random() * models.length)])
    return answer({ event_id: 'practice' })
  }
  if (path === '/queue/data') {
    const model = jobs.get(url.searchParams.get('session_hash') ?? '') ?? models[0]
    res.setHeader('content-type', 'text/event-stream')
    const say = (m: unknown, ms: number) => setTimeout(() => res.write(`data: ${JSON.stringify(m)}\n\n`), ms)
    say({ msg: 'estimation', rank: 2 }, 300)
    say({ msg: 'process_starts' }, 1800)
    say({ msg: 'process_completed', success: true, output: { data: [{ url: `${url.origin}/api/practice/${model}.glb` }, model] } }, 4500)
    setTimeout(() => res.end(), 4700)
    return
  }
  const model = path.slice(1).replace('.glb', '')
  if (models.includes(model)) { res.setHeader('content-type', 'model/gltf-binary'); return res.end(readFileSync(`site/example-models/${model}.glb`)) }
  res.statusCode = 404
  res.end()
}

export function apiInDev(): Plugin {
  return {
    name: 'muni-api',
    configureServer(server) {
      const db = database()
      server.middlewares.use('/api', async (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse) => {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const here = new URL(`http://${req.headers.host}${req.originalUrl}`)
        if (here.pathname.startsWith('/api/practice')) return practice(here, Buffer.concat(chunks), res)
        const env: Record<string, string> = settings()
        if (env.PRACTICE_AI === '1') Object.assign(env, { LIMIT_PREVIEWS: '200', LIMIT_ALL: '200', MODAL_URL: '', ALERT_TOPIC: '', HF_TOKEN: 'practice', HF_SPACE: `${here.origin}/api/practice` })
        const headers = new Headers(Object.entries(req.headers).flatMap(([k, v]) => (typeof v === 'string' && !k.startsWith(':') ? [[k, v] as [string, string]] : [])))
        const request = new Request(here, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined })
        const { handle } = (await server.ssrLoadModule(new URL('./api.ts', import.meta.url).pathname.replaceAll('%20', ' '))) as typeof import('./api.ts')
        const answer = await handle(request, { DB: db, ...env } as Env)
        res.statusCode = answer.status
        answer.headers.forEach((v, k) => res.setHeader(k, v))
        res.end(Buffer.from(await answer.arrayBuffer()))
      })
    },
  }
}
