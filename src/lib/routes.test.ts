import { describe, expect, it } from 'vitest'
import { pathForAppState, resolveRoute } from './routes'

describe('SPA route resolution', () => {
  it('resolves deep paths for Amplify refresh support', () => {
    expect(resolveRoute('/guardian')).toEqual({
      destination: 'profile',
      profileSection: 'guardians',
      canonicalPath: '/guardian',
    })
    expect(resolveRoute('/reminders/')).toEqual({
      destination: 'profile',
      profileSection: 'reminders',
      canonicalPath: '/reminders',
    })
    expect(resolveRoute('/telegram')).toEqual({
      destination: 'profile',
      profileSection: 'guardians',
      canonicalPath: '/telegram',
    })
    expect(resolveRoute('/onboarding')).toEqual({
      destination: 'home',
      profileSection: 'main',
      canonicalPath: '/onboarding',
    })
    expect(resolveRoute('/camera')).toEqual({
      destination: 'camera',
      profileSection: 'main',
      canonicalPath: '/camera',
    })
    expect(resolveRoute('/unknown-path')).toEqual({
      destination: 'home',
      profileSection: 'main',
      canonicalPath: '/',
    })
  })

  it('computes clean URLs while preserving /telegram and /onboarding contexts', () => {
    expect(pathForAppState('home', 'main', '/')).toBe('/')
    expect(pathForAppState('home', 'main', '/onboarding')).toBe('/onboarding')
    expect(pathForAppState('camera', 'main', '/')).toBe('/camera')
    expect(pathForAppState('profile', 'guardians', '/')).toBe('/guardian')
    expect(pathForAppState('profile', 'guardians', '/telegram')).toBe('/telegram')
    expect(pathForAppState('profile', 'reminders', '/')).toBe('/reminders')
    expect(pathForAppState('profile', 'main', '/')).toBe('/profile')
  })
})

