import { describe, expect, it } from 'vitest'
import { hasSeenTour, markTourSeen, shouldAutoStartTour } from './tour'

function createMemoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value)
    },
  }
}

describe('post-sign-in tour helper', () => {
  it('marks and reads tour completion per user', () => {
    const storage = createMemoryStorage()
    expect(hasSeenTour('senior-1', storage)).toBe(false)
    markTourSeen('senior-1', storage)
    expect(hasSeenTour('senior-1', storage)).toBe(true)
    expect(hasSeenTour('senior-2', storage)).toBe(false)
  })

  it('auto-starts on first visit or immediately after an explicit sign-in transition', () => {
    const storage = createMemoryStorage()
    expect(shouldAutoStartTour('senior-1', false, storage)).toBe(true)

    markTourSeen('senior-1', storage)
    expect(shouldAutoStartTour('senior-1', false, storage)).toBe(false)
    expect(shouldAutoStartTour('senior-1', true, storage)).toBe(true)
  })
})
