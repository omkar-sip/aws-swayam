import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { hasActiveConsentScope } from './authorization.js'

test('approved consent enables only the selected purpose', () => {
  const grant = { status: 'approved', scopes: { checkins: true, reminders: false } }
  assert.equal(hasActiveConsentScope(grant, 'checkins'), true)
  assert.equal(hasActiveConsentScope(grant, 'reminders'), false)
})

test('revoked consent blocks future sends even when the old scope remains in data', () => {
  const revokedGrant = { status: 'revoked', scopes: { checkins: true, reminders: true } }
  assert.equal(hasActiveConsentScope(revokedGrant, 'checkins'), false)
  assert.equal(hasActiveConsentScope(revokedGrant, 'reminders'), false)
})

test('missing or malformed grants fail closed', () => {
  assert.equal(hasActiveConsentScope(undefined, 'checkins'), false)
  assert.equal(hasActiveConsentScope({ status: 'approved' }, 'checkins'), false)
  assert.equal(hasActiveConsentScope({ status: 'approved', scopes: { checkins: 'true' } }, 'checkins'), false)
})
