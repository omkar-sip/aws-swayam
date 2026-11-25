import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import { doc, setDoc } from 'firebase/firestore'
import { getBytes, ref, uploadBytes } from 'firebase/storage'

const projectId = 'demo-swayam'
let testEnv: RulesTestEnvironment | undefined

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: fs.readFileSync(path.resolve('firestore.rules'), 'utf8') },
    storage: { rules: fs.readFileSync(path.resolve('storage.rules'), 'utf8') },
  })
})

afterEach(async () => { if (testEnv) await testEnv.clearFirestore() })
afterAll(async () => { if (testEnv) await testEnv.cleanup() })

function context(uid: string, role?: string) {
  if (!testEnv) throw new Error('Rules test environment was not initialized')
  return testEnv.authenticatedContext(uid, role ? { role } : {}).storage()
}

function firestoreContext(uid: string, role: string) {
  if (!testEnv) throw new Error('Rules test environment was not initialized')
  return testEnv.authenticatedContext(uid, { role }).firestore()
}

describe('Swayam Storage authorization', () => {
  it('allows an approved senior to upload and read a private document', async () => {
    const file = ref(context('senior-1', 'senior'), 'seniors/senior-1/privateDocuments/doc-1/result.txt')
    await assertSucceeds(uploadBytes(file, new Uint8Array([1, 2, 3]), { contentType: 'text/plain' }))
    await assertSucceeds(getBytes(file))
  })

  it('denies an unassigned user from using a senior private path', async () => {
    const file = ref(context('senior-1'), 'seniors/senior-1/privateDocuments/doc-1/result.txt')
    await assertFails(uploadBytes(file, new Uint8Array([1, 2, 3]), { contentType: 'text/plain' }))
  })

  it('allows only an approved documents scope to read a senior document', async () => {
    const seniorFile = ref(context('senior-1', 'senior'), 'seniors/senior-1/privateDocuments/doc-1/result.txt')
    await assertSucceeds(uploadBytes(seniorFile, new Uint8Array([1, 2, 3]), { contentType: 'text/plain' }))
    await assertFails(getBytes(ref(context('guardian-1', 'guardian'), 'seniors/senior-1/privateDocuments/doc-1/result.txt')))

    const grantRef = doc(firestoreContext('senior-1', 'senior'), 'seniors/senior-1/guardianGrants/guardian-1')
    await assertSucceeds(setDoc(grantRef, {
      seniorId: 'senior-1', guardianId: 'guardian-1', status: 'pending', scopes: { documents: true },
    }))
    await assertSucceeds(setDoc(grantRef, {
      seniorId: 'senior-1', guardianId: 'guardian-1', status: 'approved', scopes: { documents: true },
    }))
    await assertSucceeds(getBytes(ref(context('guardian-1', 'guardian'), 'seniors/senior-1/privateDocuments/doc-1/result.txt')))
  })

  it('blocks a revoked documents scope', async () => {
    const seniorFile = ref(context('senior-1', 'senior'), 'seniors/senior-1/privateDocuments/doc-1/result.txt')
    await assertSucceeds(uploadBytes(seniorFile, new Uint8Array([1, 2, 3]), { contentType: 'text/plain' }))
    const grantRef = doc(firestoreContext('senior-1', 'senior'), 'seniors/senior-1/guardianGrants/guardian-1')
    await assertSucceeds(setDoc(grantRef, {
      seniorId: 'senior-1', guardianId: 'guardian-1', status: 'pending', scopes: { documents: true },
    }))
    await assertSucceeds(setDoc(grantRef, {
      seniorId: 'senior-1', guardianId: 'guardian-1', status: 'revoked', scopes: { documents: true },
    }))
    await assertFails(getBytes(ref(context('guardian-1', 'guardian'), 'seniors/senior-1/privateDocuments/doc-1/result.txt')))
  })
})
