// Checks that a change to the pattern code leaves every pattern as it was.
// Writes out every example's pattern (and any saved designs you give it) at
// every size, then compares that with an earlier run.
//
//   node scripts/pattern-check.mjs save before.json [designs.json ...]
//   ...change the code...
//   node scripts/pattern-check.mjs compare before.json [designs.json ...]
//
// designs.json is a list of { code, shape } with shape as the site stores it
// (the `shape` column of the designs table). Nothing here changes any design.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'

const [command, file, ...designFiles] = process.argv.slice(2)
if (!['save', 'compare'].includes(command) || !file) {
  console.log('Use: node scripts/pattern-check.mjs save|compare <file.json> [designs.json ...]')
  process.exit(1)
}

const root = new URL('..', import.meta.url).pathname.replaceAll('%20', ' ')
const vite = await createServer({ configFile: false, cacheDir: 'node_modules/.vite-scripts', optimizeDeps: { noDiscovery: true }, root, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' })
const { measure, unpack } = await vite.ssrLoadModule('/site/src/pipeline.ts')
const { textToShape } = await vite.ssrLoadModule('/site/src/online.ts')
const { DEFAULT_GAUGE } = await vite.ssrLoadModule('/src/lib/pieces.ts')

const shapes = []
const examples = `${root}site/public/examples/`
for (const name of readdirSync(examples).filter((f) => f.endsWith('.bin')).sort()) {
  const b = readFileSync(examples + name)
  shapes.push([`example ${name.slice(0, -4)}`, unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength))])
}
for (const f of designFiles) for (const d of JSON.parse(readFileSync(f, 'utf8'))) shapes.push([`design ${d.code}`, await textToShape(d.shape)])

/** What a maker reads, plus where each piece sits, rounded so float noise doesn't count. */
const r2 = (v) => Math.round(v * 100) / 100
function written(shape, inches) {
  const { pieces, warnings } = measure(shape, inches * 2.54, DEFAULT_GAUGE)
  return {
    warnings,
    pieces: pieces.map((p) => ({
      name: p.name, note: p.note, counts: p.counts.join(' '), open: !!p.open, flat: !!p.flat, sew: p.sew, sewAt: p.sewAt,
      at: p.copies.map((rings) => rings.map((r) => [r.points.slice(0, 3), r2(r.length)].flat().map(r2).join(',')).join(' ')),
    })),
  }
}

const now = {}
for (const [name, shape] of shapes) for (const inches of [4, 6, 8, 10]) now[`${name} at ${inches} in`] = written(shape, inches)
await vite.close()

if (command === 'save') {
  writeFileSync(file, JSON.stringify(now, null, 1))
  console.log(`Saved ${Object.keys(now).length} patterns from ${shapes.length} shapes.`)
} else {
  const before = JSON.parse(readFileSync(file, 'utf8'))
  const changed = Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(before[k]))
  for (const k of changed) {
    const was = before[k], is = now[k]
    console.log(`\nCHANGED: ${k}`)
    if (!was) { console.log('  (new)'); continue }
    console.log(`  was: ${was.pieces.map((p) => p.name + (p.note ? ` (${p.note})` : '')).join(', ')}${was.warnings.length ? ` | ${was.warnings.join(' ')}` : ''}`)
    console.log(`  now: ${is.pieces.map((p) => p.name + (p.note ? ` (${p.note})` : '')).join(', ')}${is.warnings.length ? ` | ${is.warnings.join(' ')}` : ''}`)
  }
  console.log(`\n${Object.keys(now).length - changed.length} of ${Object.keys(now).length} patterns are exactly as before.`)
}
