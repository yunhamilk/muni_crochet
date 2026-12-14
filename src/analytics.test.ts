import { describe, expect, it } from 'vitest'
import { campaign, initAnalytics, publicPath, trackEtsyClick, trackPageview } from './analytics'

describe('analytics', () => {
  it('does nothing when no site ID is set', () => {
    expect(() => {
      initAnalytics()
      trackPageview()
      trackEtsyClick('header')
    }).not.toThrow()
  })

  it('keeps where someone came from, and nothing else from the address', () => {
    expect(campaign('?utm_source=tiktok&utm_campaign=launch&code=MUNI-7K4P-X9&email=a@b.c')).toBe('?utm_source=tiktok&utm_campaign=launch')
    expect(campaign('?code=MUNI-7K4P-X9')).toBe('')
  })

  it('never counts a design code', () => {
    expect(publicPath('/design/MUNI-7K4P-X9')).toBe('/design')
    expect(publicPath('/follow/muni-7k4p-x9')).toBe('/follow')
    expect(publicPath('/example/owl')).toBe('/example/owl')
    expect(publicPath('/')).toBe('/')
  })
})
