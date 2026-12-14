// A finished order's pattern, saved exactly as the owner checked it. Without
// this, an order would be counted again on every visit, and could change when
// our calculator does.

import type { Ring } from '../../src/lib/chart'
import type { Gauge, PatternPiece } from '../../src/lib/pieces'
import { textOf, textTo } from './online'
import type { Measured } from './pipeline'

export interface Frozen { heightCm: number; gauge: Gauge; measured: Measured }

const short = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v)

export async function freeze({ heightCm, gauge, measured: m }: Frozen): Promise<string> {
  // Of the model itself only its outermost points are needed, for the size of the picture.
  const far = [-1, -1, -1, -1, -1], most = [-Infinity, -Infinity, -Infinity, -Infinity, -Infinity]
  for (let i = 0; i < m.positions.length; i += 3) {
    const [x, y, z] = m.positions.subarray(i, i + 3)
    ;[x, -x, y, -y, Math.hypot(x, z)].forEach((v, k) => { if (v > most[k]) { most[k] = v; far[k] = i } })
  }
  const pieces = m.pieces.map(({ rings, copies, ...p }) => ({ ...p, copies: copies ?? [rings ?? []] }))
  return textOf(new TextEncoder().encode(JSON.stringify({ v: 1, heightCm, gauge, warnings: m.warnings, far: far.flatMap((i) => [...m.positions.subarray(i, i + 3)]), pieces }, short)))
}

export async function thaw(text: string): Promise<Frozen> {
  const f = JSON.parse(new TextDecoder().decode(await textTo(text))) as { heightCm: number; gauge: Gauge; warnings: string[]; far: number[]; pieces: (PatternPiece & { copies: (Ring | null)[][] })[] }
  return { heightCm: f.heightCm, gauge: f.gauge, measured: { warnings: f.warnings, positions: Float32Array.from(f.far), pieces: f.pieces.map((p) => ({ ...p, rings: p.copies[0] })) } }
}
