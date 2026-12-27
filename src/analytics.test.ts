import { describe, expect, it, vi } from 'vitest'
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

describe('preview answers', () => {
  it('sends the answer and each reason, with no design code', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_UMAMI_WEBSITE_ID', 'test-site')
    const sent: Record<string, unknown>[] = []
    vi.stubGlobal('window', { umami: { track: (f?: (p: Record<string, unknown>) => Record<string, unknown>) => { if (f) sent.push(f({})) } } })
    vi.stubGlobal('location', { pathname: '/design/MUNI-7K4P-X9', search: '' })
    vi.stubGlobal('document', { createElement: () => ({ dataset: {} }), head: { appendChild: () => {} } })
    const a = await import('./analytics')
    a.initAnalytics()
    a.trackLooks('no')
    a.trackLooks('missing')
    a.trackLooks('yes')
    expect(sent).toEqual([
      { url: '/design', name: 'looks-wrong', data: {} },
      { url: '/design', name: 'looks-wrong-why', data: { why: 'missing' } },
      { url: '/design', name: 'looks-right', data: {} },
    ])
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })
})
