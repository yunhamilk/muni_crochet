// Find "loose lines" in a drawing: strokes with a free end, like whiskers,
// fur flicks or stray marks. They make AI 3D models sprout spikes and floating
// bits. Closed outlines (the body, the head) are never loose, no matter how
// thin they're drawn, because a closed loop has no free end.
//
// How it works, on a black/white pixel mask (1 = ink):
//  1. Thin every stroke down to a 1-pixel-wide "skeleton" (its center line).
//  2. From every free end of the skeleton, walk along the line until it hits a
//     junction (where it meets another line). That stretch is a "branch".
//  3. Branches shorter than `maxLength` are loose lines. Blobs (filled-in
//     eyes, a colored nose) are kept even if short, because they're much
//     wider than an ordinary line.
//  4. Every ink pixel belongs to the nearest piece of skeleton, so erasing a
//     branch erases the whole stroke around it.

/** Zhang-Suen thinning: shrink strokes to 1-pixel-wide center lines. */
export function skeletonize(mask: Uint8Array, w: number, h: number): Uint8Array {
  const s = mask.slice()
  // Ignore the 1-pixel border so neighbor lookups never go off the image.
  for (let x = 0; x < w; x++) s[x] = s[(h - 1) * w + x] = 0
  for (let y = 0; y < h; y++) s[y * w] = s[y * w + w - 1] = 0
  let pixels: number[] = []
  for (let i = 0; i < s.length; i++) if (s[i]) pixels.push(i)

  let changed = true
  while (changed) {
    changed = false
    for (let pass = 0; pass < 2; pass++) {
      const remove: number[] = []
      for (const i of pixels) {
        // Neighbors clockwise from north: p2..p9
        const p2 = s[i - w], p3 = s[i - w + 1], p4 = s[i + 1], p5 = s[i + w + 1]
        const p6 = s[i + w], p7 = s[i + w - 1], p8 = s[i - 1], p9 = s[i - w - 1]
        const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
        if (b < 2 || b > 6) continue
        const a = (+(!p2 && p3)) + (+(!p3 && p4)) + (+(!p4 && p5)) + (+(!p5 && p6)) +
          (+(!p6 && p7)) + (+(!p7 && p8)) + (+(!p8 && p9)) + (+(!p9 && p2))
        if (a !== 1) continue
        if (pass === 0 ? p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0 : p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0)
          remove.push(i)
      }
      for (const i of remove) s[i] = 0
      if (remove.length) {
        changed = true
        pixels = pixels.filter((i) => s[i])
      }
    }
  }
  return s
}

export interface LooseLineResult {
  /** The drawing with loose lines erased (1 = ink). */
  kept: Uint8Array
  /** Just the erased ink (1 = erased), for showing in red. */
  removed: Uint8Array
  /** How many separate loose lines were erased. */
  count: number
}

/**
 * Erase loose lines up to `maxLength` pixels long (measured along the line).
 * `maxLength` 0 erases nothing.
 *
 * Runs a few passes: when whiskers cross the outline or each other, erasing
 * their tips leaves a short stub with a new free end, which the next pass erases.
 */
export function removeLooseLines(mask: Uint8Array, w: number, h: number, maxLength: number, passes = 3): LooseLineResult {
  let kept = mask
  const removed = new Uint8Array(mask.length)
  let count = 0
  for (let p = 0; p < passes; p++) {
    const r = onePass(kept, w, h, maxLength)
    if (r.count === 0) break
    for (let i = 0; i < removed.length; i++) removed[i] |= r.removed[i]
    count += r.count
    kept = r.kept
  }
  return { kept, removed, count }
}

function onePass(mask: Uint8Array, w: number, h: number, maxLength: number): LooseLineResult {
  const empty = { kept: mask, removed: new Uint8Array(mask.length), count: 0 }
  if (maxLength <= 0) return empty
  const skel = skeletonize(mask, w, h)
  const ring = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1] // clockwise from north
  // "Crossing number": how many separate lines leave this pixel.
  // 1 = a free end, 2 = the middle of a line, 3+ = a junction.
  const crossings = (i: number) => {
    let c = 0
    for (let k = 0; k < 8; k++) if (!skel[i + ring[k]] && skel[i + ring[(k + 1) % 8]]) c++
    return c
  }

  // Each skeleton pixel gets a branch id: 0 = keep, 1.. = a loose branch.
  const branchOf = new Int32Array(mask.length)
  const branchLen: number[] = [0]
  const seen = new Uint8Array(mask.length)
  let skelPixels = 0
  for (let i = 0; i < skel.length; i++) {
    if (!skel[i]) continue
    skelPixels++
    if (seen[i] || crossings(i) !== 1) continue // start only at free ends
    // Collect the line from this free end, stopping at junctions (which are
    // kept) or once it's longer than maxLength (then it's not loose).
    const path = [i]
    seen[i] = 1
    let tooLong = false
    for (let k = 0; k < path.length && !tooLong; k++) {
      // A pixel touching a junction is the end of this branch: going further
      // would leak into the line it's attached to (e.g. a whisker into the outline).
      if (ring.some((d) => skel[path[k] + d] && crossings(path[k] + d) >= 3)) continue
      for (const d of ring) {
        const n = path[k] + d
        if (!skel[n] || seen[n] || crossings(n) >= 3) continue
        seen[n] = 1
        path.push(n)
        if (path.length > maxLength) { tooLong = true; break }
      }
    }
    if (!tooLong) {
      const id = branchLen.length
      branchLen.push(path.length)
      for (const p of path) branchOf[p] = id
    } else for (const p of path) seen[p] = 0 // let the other end try too
  }
  if (branchLen.length === 1) return empty

  // Give every ink pixel the branch id of the nearest skeleton pixel, by
  // spreading outward from the skeleton through the ink (breadth-first).
  const owner = new Int32Array(mask.length).fill(-1)
  let queue: number[] = []
  for (let i = 0; i < skel.length; i++) if (skel[i]) { owner[i] = branchOf[i]; queue.push(i) }
  while (queue.length) {
    const next: number[] = []
    for (const i of queue)
      for (const d of [-w, -1, 1, w]) {
        const j = i + d
        if (j < 0 || j >= mask.length || !mask[j] || owner[j] !== -1) continue
        if ((d === -1 && i % w === 0) || (d === 1 && i % w === w - 1)) continue
        owner[j] = owner[i]
        next.push(j)
      }
    queue = next
  }

  // Keep blobs: a branch whose ink is much wider than the drawing's typical
  // line is a filled shape (an eye, a nose), not a whisker.
  let ink = 0
  for (let i = 0; i < mask.length; i++) ink += mask[i]
  const typicalWidth = ink / Math.max(1, skelPixels)
  const pixelsIn = new Array(branchLen.length).fill(0)
  for (let i = 0; i < owner.length; i++) if (owner[i] > 0) pixelsIn[owner[i]]++
  const erase = branchLen.map((len, id) => id > 0 && pixelsIn[id] / len <= typicalWidth * 2.5)

  const kept = new Uint8Array(mask.length)
  const removed = new Uint8Array(mask.length)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    if (owner[i] > 0 && erase[owner[i]]) removed[i] = 1
    else kept[i] = 1
  }
  return { kept, removed, count: erase.filter(Boolean).length }
}
