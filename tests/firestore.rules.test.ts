import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc } from 'firebase/firestore'

const projectId = 'demo-swayam'
let testEnv: RulesTestEnvironment | undefined

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: fs.readFileSync(path.resolve('firestore.rules'), 'utf8'),
    },
  })
})

afterEach(async () => { if (testEnv) await testEnv.clearFirestore() })
afterAll(async () => { if (testEnv) await testEnv.cleanup() })

function seniorDb() {
  if (!testEnv) throw new Error('Rules test environment was not initialized')
  return testEnv.authenticatedContext('senior-1', { role: 'senior' }).firestore()
}

function guardianDb() {
  if (!testEnv) throw new Error('Rules test environment was not initialized')
  return testEnv.authenticatedContext('guardian-1', { role: 'guardian' }).firestore()
}

describe('Swayam Firestore authorization', () => {
  it('allows a senior to create and read their own check-in', async () => {
    const checkin = doc(seniorDb(), 'seniors/senior-1/checkins/checkin-1')
    await assertSucceeds(setDoc(checkin, { mood: 'tired', confirmed: true }))
    await assertSucceeds(getDoc(checkin))
  })

  it('denies an unapproved guardian access to a check-in', async () => {
    const checkin = doc(seniorDb(), 'seniors/senior-1/checkins/checkin-1')
    await assertSucceeds(setDoc(checkin, { mood: 'tired', confirmed: true }))
    await assertFails(getDoc(doc(guardianDb(), 'seniors/senior-1/checkins/checkin-1')))
  })

  it('allows only the senior to approve a scoped guardian grant', async () => {
    const grant = doc(seniorDb(), 'seniors/senior-1/guardianGrants/guardian-1')
    await assertSucceeds(setDoc(grant, {
      seniorId: 'senior-1',
      guardianId: 'guardian-1',
      status: 'pending',
      scopes: { checkins: true },
    }))
    await assertSucceeds(setDoc(grant, {
      seniorId: 'senior-1',
      guardianId: 'guardian-1',
      status: 'approved',
      scopes: { checkins: true },
    }))
    await assertFails(setDoc(doc(guardianDb(), 'seniors/senior-1/guardianGrants/guardian-1'), {
      seniorId: 'senior-1', guardianId: 'guardian-1', status: 'approved', scopes: { documents: true },
    }))
  })

  it('does not expose transcripts to a guardian without an explicit scope', async () => {
    const transcript = doc(seniorDb(), 'seniors/senior-1/transcripts/turn-1')
    await assertSucceeds(setDoc(transcript, { sourceLanguage: 'en', text: 'synthetic fixture only' }))
    await assertFails(getDoc(doc(guardianDb(), 'seniors/senior-1/transcripts/turn-1')))
  })

  it('allows a documents scope and blocks it after revocation', async () => {
    const documentRef = doc(seniorDb(), 'seniors/senior-1/documents/document-1')
    await assertSucceeds(setDoc(documentRef, { schemaVersion: 1, summary: 'synthetic fixture only' }))
    const grantRef = doc(seniorDb(), 'seniors/senior-1/guardianGrants/guardian-1')
    await assertSucceeds(setDoc(grantRef, {
      seniorId: 'senior-1', guardianId: 'guardian-1', status: 'pending', scopes: { documents: true },
    }))
    await assertSucceeds(setDoc(grantRef, {
      seniorId: 'senior-1', guardianId: 'guardian-1', status: 'approved', scopes: { documents: true },
    }))
    await assertSucceeds(getDoc(doc(guardianDb(), 'seniors/senior-1/documents/document-1')))
    await assertSucceeds(setDoc(grantRef, {
      seniorId: 'senior-1', guardianId: 'guardian-1', status: 'revoked', scopes: { documents: true },
    }))
    await assertFails(getDoc(doc(guardianDb(), 'seniors/senior-1/documents/document-1')))
  })

  it('allows a signed-in user to create their own pending role request', async () => {
    const request = doc(testEnv!.authenticatedContext('new-user').firestore(), 'roleRequests/new-user')
    await assertSucceeds(setDoc(request, {
      userId: 'new-user', requestedRole: 'senior', guardianInviteId: null, status: 'pending',
    }))
    await assertSucceeds(getDoc(request))
  })

  it('requires a guardian invitation and blocks client approval', async () => {
    const guardian = testEnv!.authenticatedContext('new-guardian').firestore()
    const request = doc(guardian, 'roleRequests/new-guardian')
    await assertFails(setDoc(request, {
      userId: 'new-guardian', requestedRole: 'guardian', guardianInviteId: null, status: 'pending',
    }))
    await assertSucceeds(setDoc(request, {
      userId: 'new-guardian', requestedRole: 'guardian', guardianInviteId: 'invite-123', status: 'pending',
    }))
    await assertFails(setDoc(request, {
      userId: 'new-guardian', requestedRole: 'guardian', guardianInviteId: 'invite-123', status: 'approved',
    }))
  })
})
