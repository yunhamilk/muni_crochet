// Clean up an uploaded drawing: make it pure black lines on a white background,
// which is what sketch-based tools expect. Works on raw RGBA pixel arrays.

/** Brightness 0 (black) to 255 (white), weighted the way eyes see color. */
const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b

/**
 * Every pixel darker than `threshold` becomes black, everything else white.
 * Transparent pixels count as white (paper).
 */
export function toBlackOnWhite(rgba: Uint8ClampedArray, threshold = 128): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length)
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3] / 255
    // Blend over white paper first so transparent PNGs work.
    const l = lum(rgba[i], rgba[i + 1], rgba[i + 2]) * alpha + 255 * (1 - alpha)
    const v = l < threshold ? 0 : 255
    out[i] = out[i + 1] = out[i + 2] = v
    out[i + 3] = 255
  }
  return out
}

/** Bounding box of the black pixels, or null if the page is blank. */
export function inkBounds(bw: Uint8ClampedArray, width: number, height: number) {
  let x0 = width, y0 = height, x1 = -1, y1 = -1
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (bw[(y * width + x) * 4] === 0) {
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  return x1 < 0 ? null : { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }
}
