import { describe, expect, it } from 'vitest'
import { describeStatus, explainError } from './tripoSpace'

describe('describeStatus', () => {
  it('explains queue position and wait time', () => {
    expect(describeStatus({ stage: 'pending', position: 3, eta: 41.2 })).toBe('Waiting in line: 3 ahead of you, about 42 s')
    expect(describeStatus({ stage: 'pending', position: 0, eta: 10.2 })).toBe('Starting… (usually about 11 s)')
    expect(describeStatus({ stage: 'pending' })).toBe('Starting…')
    expect(describeStatus({ stage: 'generating' })).toBe('Building the 3D shape…')
  })
})

describe('explainError', () => {
  it('turns a ZeroGPU quota error into advice', () => {
    const msg = explainError('You have exceeded your GPU quota (60s requested vs. 12s left). Try again in 0:20:00')
    expect(msg).toMatch(/free Hugging Face GPU allowance/)
    expect(explainError("You have exceeded your ZeroGPU runs limit.")).toMatch(/token/)
    expect(msg).toMatch(/load a \.glb file/)
  })

  it('explains a sleeping Space and network trouble', () => {
    expect(explainError('Space is paused')).toMatch(/isn't awake/)
    expect(explainError('Failed to fetch')).toMatch(/internet connection/)
  })

  it('passes other messages through', () => {
    expect(explainError('Something odd')).toBe('Something odd')
  })
})
