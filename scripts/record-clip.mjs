// Films an example being made, for its card on Home: site/public/examples/<id>-making.mp4
// Run `npm run dev:site` first, then: node scripts/record-clip.mjs bunny
// Needs Google Chrome and ffmpeg.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const id = process.argv[2] ?? 'bunny'
const dir = mkdtempSync(join(tmpdir(), 'clip-'))
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 640, height: 640 } })
await page.goto(`http://localhost:5180/__still/${id}`)
await page.waitForSelector('[data-ready=true] canvas', { timeout: 60000 })
const moments = await page.evaluate(() => window.film.moments)
const list = []
const shoot = async (m, seconds) => {
  await page.evaluate((m) => window.film.show(m), m)
  await page.waitForTimeout(120)
  const file = join(dir, `${list.length}.png`)
  await page.screenshot({ path: file })
  list.push(`file '${file}'\nduration ${seconds}`)
}
for (const m of moments) await shoot(m, m.ms / 1000)
await shoot(null, 1.2)
await browser.close()
writeFileSync(join(dir, 'list.txt'), list.join('\n') + `\nfile '${join(dir, `${list.length - 1}.png`)}'\n`)
const out = new URL(`../site/public/examples/${id}-making.mp4`, import.meta.url).pathname.replaceAll('%20', ' ')
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=24,scale=640:640', '-pix_fmt', 'yuv420p', '-crf', '27', '-movflags', '+faststart', out])
rmSync(dir, { recursive: true })
console.log('saved', out)
