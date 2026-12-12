import { describe, expect, it } from 'vitest'
import { initAnalytics, trackEtsyClick, trackPageview } from './analytics'

describe('analytics', () => {
  it('does nothing when no site ID is set', () => {
    expect(() => {
      initAnalytics()
      trackPageview()
      trackEtsyClick('header')
    }).not.toThrow()
  })
})
