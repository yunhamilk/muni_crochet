// Runs example drawings through the real pipeline.
//
//   npm run dev:site                      (in another window)
//   node scripts/make-examples.mjs bunny  (or no names for all of them)
//
// For each drawing in site/example-drawings/<id>.png that is listed in
// site/src/examples.ts: sends it to the AI (unless site/example-models/<id>.glb
// is already there), finds the pieces, and saves the drawing, the shape and a
// picture to site/public/examples. Needs Google Chrome. The free AI allows
// about 3 drawings a day, or more with a Hugging Face login:
//   HF_TOKEN="$(cat ~/.cache/huggingface/token)" node scripts/make-examples.mjs
// SEED=1 (2, 3...) gives a different result for the same drawing; delete its .glb first.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const at = (path) => new URL(`../site/${path}`, import.meta.url)
const vite = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-scripts', optimizeDeps: { noDiscovery: true }, root: new URL('..', import.meta.url).pathname.replaceAll('%20', ' '), server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' })
const { ALL } = await vite.ssrLoadModule('/site/src/examples.ts')
const { analyse, pack } = await vite.ssrLoadModule('/site/src/pipeline.ts')
const { generate3D } = await vite.ssrLoadModule('/src/lib/tripoSpace.ts')
const wanted = process.argv.slice(2)
mkdirSync(at('example-models'), { recursive: true })

const ready = []
for (const x of ALL) {
  if (wanted.length && !wanted.includes(x.id)) continue
  const model = at(`example-models/${x.id}.glb`)
  if (!existsSync(model)) {
    try {
      const sketch = new Blob([readFileSync(at(`example-drawings/${x.id}.png`))], { type: 'image/png' })
      const r = await generate3D({ sketch, prompt: x.what, scribbleConfidence: 0.4, seed: Number(process.env.SEED ?? 0), token: process.env.HF_TOKEN })
      writeFileSync(model, Buffer.from(r.glb))
      console.log(x.id, `made by the AI in ${Math.round(r.seconds)} s`)
    } catch (e) {
      console.log(x.id, 'stopped:', e.message)
      break
    }
  }
  const file = readFileSync(model)
  const shape = await analyse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  writeFileSync(at(`public/examples/${x.id}.bin`), pack(shape))
  copyFileSync(at(`example-drawings/${x.id}.png`), at(`public/examples/${x.id}.png`))
  console.log(x.id, `${shape.parts.length} parts`)
  ready.push(x.id)
}
await vite.close()

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 700, height: 700 }, deviceScaleFactor: 2 })
page.on('pageerror', (e) => console.log('page error:', e.message))
for (const id of ready) {
  await page.goto(`http://localhost:5180/__still/${id}`)
  await page.waitForSelector('[data-ready=true] canvas', { timeout: 60000 })
  await page.waitForTimeout(1500)
  const data = await page.evaluate(() => {
    const to = document.createElement('canvas')
    to.width = to.height = 960
    to.getContext('2d').drawImage(document.querySelector('canvas'), 0, 0, 960, 960)
    return to.toDataURL('image/webp', 0.86)
  })
  writeFileSync(at(`public/examples/${id}.webp`), Buffer.from(data.split(',')[1], 'base64'))
  console.log(id, 'photographed')
}
await browser.close()
const list = at('src/examples-ready.json')
const before = JSON.parse(readFileSync(list, 'utf8'))
writeFileSync(list, JSON.stringify(ALL.map((x) => x.id).filter((id) => before.includes(id) || ready.includes(id))) + '\n')
process.exit(0)
