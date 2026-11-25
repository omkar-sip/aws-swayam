import { beforeEach, describe, expect, it } from 'vitest'
import { useConsentStore } from './consentStore'

describe('consent store', () => {
  beforeEach(() => useConsentStore.setState({ scopes: { checkins: false, reminders: false, documents: false, transcripts: false }, inviteCode: '', expiresInDays: null, status: 'idle', error: '' }))

  it('keeps all sharing scopes off by default', () => {
    expect(Object.values(useConsentStore.getState().scopes).some(Boolean)).toBe(false)
  })

  it('changes only the selected scope', () => {
    useConsentStore.getState().setScope('checkins', true)
    expect(useConsentStore.getState().scopes).toEqual({ checkins: true, reminders: false, documents: false, transcripts: false })
  })
})
