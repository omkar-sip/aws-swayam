import { describe, expect, it } from 'vitest'
import { matchesDonePhrase, matchesWakeWord, stripDonePhrase } from './wakeWord'

describe('phonetic wake word and done phrase matching', () => {
  it('matches hello and phonetic variants of Hello / Swayam', () => {
    expect(matchesWakeWord('Hello Swayam')).toBe(true)
    expect(matchesWakeWord('helo')).toBe(true)
    expect(matchesWakeWord('helloo')).toBe(true)
    expect(matchesWakeWord('हेलो')).toBe(true)
    expect(matchesWakeWord('ಹಲೋ')).toBe(true)
    expect(matchesWakeWord('helo svayam')).toBe(true)
    expect(matchesWakeWord('hey suyam can you help')).toBe(true)
    expect(matchesWakeWord('random background noise')).toBe(false)
  })

  it('detects and strips done phrases cleanly', () => {
    expect(matchesDonePhrase('Set a reminder for 8 PM, done')).toBe(true)
    expect(matchesDonePhrase("I feel tired today I'm done")).toBe(true)
    expect(stripDonePhrase('Set a reminder for 8 PM, done')).toBe('Set a reminder for 8 PM,')
    expect(matchesDonePhrase('Set a reminder for 8 PM')).toBe(false)
  })
})

