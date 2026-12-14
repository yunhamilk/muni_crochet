// Colours for every part of a toy: the yarns we offer, our own themes, and
// themes from Gemini (asked through our server).

import { askColors } from './online'
import type { Toy, ToyPiece } from './toy'

export interface Yarn { id: string; name: string; hex: string }
export const YARNS: Yarn[] = ([
  ['cream', '#eadfc8'], ['white', '#f4f1ea'], ['butter', '#f0d27a'], ['ochre', '#d6982f'], ['orange', '#dc7a3a'], ['coral', '#e58a78'],
  ['blush', '#eab8ae'], ['rose', '#c4657f'], ['berry', '#96395a'], ['brick', '#b8452f'], ['rust', '#a35a34'], ['caramel', '#c08a56'],
  ['oat', '#cbb28d'], ['cocoa', '#7a5440'], ['lilac', '#b7a3d0'], ['plum', '#80587c'], ['sky', '#a3c4d8'], ['denim', '#5b7ea6'],
  ['navy', '#34476b'], ['mint', '#a8cfb8'], ['teal', '#3f8f8c'], ['moss', '#7f9b4e'], ['forest', '#42663f'], ['silver', '#b9bec4'],
  ['grey', '#8a929c'], ['charcoal', '#4c5157'],
] as const).map(([id, hex]) => ({ id, hex, name: id[0].toUpperCase() + id.slice(1) }))

export const yarnHex = (id: string) => YARNS.find((y) => y.id === id)!.hex
/** "Teal", or "Custom #12ab34" for a colour of the visitor's own. */
export const yarnName = (hex: string) => YARNS.find((y) => y.hex === hex.toLowerCase())?.name ?? `Custom ${hex}`

/** One colour per piece, by the piece's name. */
export interface Theme { name: string; colors: Record<string, string>; /** From the drawing (Gemini) rather than our own list. */ ai?: boolean }

export const colorOf = (colors: Record<string, string>, base: string, p: ToyPiece) => colors[p.name] ?? base

/** Our own themes: body, limbs, and the small things (a snout, a tail, spikes). */
const BOOK: [string, string, string, string][] = [
  ['Autumn', 'rust', 'ochre', 'cream'], ['Seaside', 'teal', 'sky', 'butter'], ['Berries', 'rose', 'berry', 'blush'],
  ['Meadow', 'moss', 'butter', 'cocoa'], ['Night', 'denim', 'navy', 'silver'], ['Sorbet', 'lilac', 'blush', 'mint'],
  ['Woodland', 'caramel', 'cocoa', 'cream'], ['Garden', 'coral', 'forest', 'butter'], ['Cloud', 'silver', 'white', 'blush'],
]
export function bookThemes(toy: Toy, from = 0, n = 3): Theme[] {
  const small = /^(snout|nose|beak|tail|piece)/i
  return Array.from({ length: n }, (_, i) => {
    const [name, body, limb, detail] = BOOK[(from + i) % BOOK.length]
    return { name, colors: Object.fromEntries(toy.pieces.map((p, k) => [p.name, yarnHex(k === 0 ? body : small.test(p.label ?? p.name) ? detail : limb)])) }
  })
}
export const BOOK_SIZE = BOOK.length

const PART_COLORS = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#42d4f4', '#f032e6', '#bfef45', '#fabed4', '#469990', '#dcbeff', '#9a6324', '#ffe119', '#800000', '#aaffc3', '#808000', '#ffd8b1', '#000075', '#a9a9a9', '#fffac8']

/**
 * A small map of the toy from the front: every part in its own flat colour
 * with its number on it. Together with the drawing, this tells Gemini which
 * part is which far better than a picture of the finished preview.
 */
export function partMap(toy: Toy, size = 384): string {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, size, size)
  const { positions: p, index, pieceOf } = toy.mesh
  const { frame } = toy
  const at = (v: number) => [((p[v * 3] - frame.x) / frame.size + 0.5) * size, (0.5 - (p[v * 3 + 1] - frame.y) / frame.size) * size]
  // Back to front, so nearer parts cover the ones behind.
  const order = Array.from({ length: index.length / 3 }, (_, t) => t)
  const deep = order.map((t) => p[index[t * 3] * 3 + 2] + p[index[t * 3 + 1] * 3 + 2] + p[index[t * 3 + 2] * 3 + 2])
  order.sort((a, b) => deep[a] - deep[b])
  for (const t of order) {
    ctx.fillStyle = ctx.strokeStyle = PART_COLORS[pieceOf[t] % PART_COLORS.length]
    ctx.beginPath()
    for (let k = 0; k < 3; k++) { const [x, y] = at(index[t * 3 + k]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y) }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  ctx.font = 'bold 20px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 5
  toy.pieces.forEach((q, i) => {
    const r = q.copies[0].rings[Math.floor(q.copies[0].rings.length / 2)].points
    const n = r.length / 3
    const mid = [0, 1].map((j) => r.reduce((a, v, k) => (k % 3 === j ? a + v : a), 0) / n)
    const [x, y] = [((mid[0] - frame.x) / frame.size + 0.5) * size, (0.5 - (mid[1] - frame.y) / frame.size) * size]
    ctx.strokeStyle = '#fff'
    ctx.strokeText(`p${i + 1}`, x, y)
    ctx.fillStyle = '#000'
    ctx.fillText(`p${i + 1}`, x, y)
  })
  return c.toDataURL('image/jpeg', 0.8)
}

async function smaller(picture: string, size = 384): Promise<string> {
  const img = new Image()
  img.src = picture
  await img.decode()
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(img, 0, 0, size, size)
  return c.toDataURL('image/jpeg', 0.8)
}

const LIGHTER: Record<string, string> = { charcoal: 'grey', navy: 'denim' }

/** Ask for themes from the drawing. Also brings better names for the parts ("Wing" instead of "Arm"). */
export async function themesFromDrawing(toy: Toy, picture: string, what: string, avoid: string[]): Promise<{ themes: Theme[]; labels: Record<string, string> }> {
  const stitches = toy.pieces.map((p) => p.counts.reduce((a, b) => a + b, 0) * p.make)
  const all = stitches.reduce((a, b) => a + b, 0)
  const parts = toy.pieces.map((p, i) => {
    const r = p.copies[0].rings
    const y = r.reduce((a, x) => a + x.points[1], 0) / r.length
    const h = (y - toy.frame.y) / toy.frame.height + 0.5
    return { id: `p${i + 1}`, guess: p.name.replace(/ \d+$/, ''), where: `${h > 0.66 ? 'top' : h > 0.33 ? 'middle' : 'bottom'}${p.make > 1 ? `, ${p.make} of them` : ''}`, share: stitches[i] / all }
  })
  const answer = await askColors({ what, drawing: await smaller(picture), map: partMap(toy), parts, yarns: YARNS, avoid })
  const name = (id: string) => toy.pieces[Number(id.slice(1)) - 1].name
  return {
    labels: Object.fromEntries(Object.entries(answer.labels).map(([id, label]) => [name(id), label])),
    // Dark eyes sit on the body or the head, and would vanish on the two darkest yarns.
    themes: answer.themes.map((t) => ({ name: t.name, ai: true, colors: Object.fromEntries(Object.entries(t.yarns).map(([id, y]) => [name(id), yarnHex((id === 'p1' || /head|face/i.test(answer.labels[id] ?? '')) && LIGHTER[y] ? LIGHTER[y] : y)])) })),
  }
}
