import { describe, expect, it } from 'vitest'
import { roleFromClaims } from './auth'

describe('trusted Swayam auth claims', () => {
  it('accepts only approved roles from custom claims', () => {
    expect(roleFromClaims({ role: 'senior' })).toBe('senior')
    expect(roleFromClaims({ role: 'guardian' })).toBe('guardian')
    expect(roleFromClaims({ role: 'support' })).toBe('support')
  })

  it('keeps missing or unrecognized claims unassigned', () => {
    expect(roleFromClaims({})).toBe('unassigned')
    expect(roleFromClaims({ role: 'admin' })).toBe('unassigned')
    expect(roleFromClaims({ role: 'guardian', scopes: ['all'] })).toBe('guardian')
  })
})
