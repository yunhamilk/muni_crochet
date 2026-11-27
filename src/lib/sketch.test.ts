import { describe, expect, it } from 'vitest'
import { inkBounds, toBlackOnWhite } from './sketch'

const px = (...vals: number[][]) => new Uint8ClampedArray(vals.flat())

describe('toBlackOnWhite', () => {
  it('thresholds gray pencil to black and paper to white', () => {
    const out = toBlackOnWhite(px([60, 60, 60, 255], [230, 225, 220, 255]))
    expect(Array.from(out)).toEqual([0, 0, 0, 255, 255, 255, 255, 255])
  })
  it('treats transparent pixels as paper', () => {
    expect(Array.from(toBlackOnWhite(px([0, 0, 0, 0])))).toEqual([255, 255, 255, 255])
  })
})

describe('inkBounds', () => {
  it('finds the drawing inside the page', () => {
    // 3x2 image with one black pixel at (2, 1)
    const W = [255, 255, 255, 255], B = [0, 0, 0, 255]
    expect(inkBounds(px(W, W, W, W, W, B), 3, 2)).toEqual({ x: 2, y: 1, width: 1, height: 1 })
    expect(inkBounds(px(W, W), 2, 1)).toBeNull()
  })
})
