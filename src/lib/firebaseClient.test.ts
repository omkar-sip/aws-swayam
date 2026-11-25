import { describe, expect, it } from 'vitest'
import { getFirebaseConfigurationStatus, getFirebaseEmulatorOptions, getFirebaseOptions } from './firebaseClient'

const completeEnv = {
  VITE_FIREBASE_API_KEY: 'real-api-key-placeholder-for-test',
  VITE_FIREBASE_AUTH_DOMAIN: 'swayam-test.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'swayam-test',
  VITE_FIREBASE_STORAGE_BUCKET: 'swayam-test.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '1234567890',
  VITE_FIREBASE_APP_ID: '1:1234567890:web:abcdef',
  VITE_FIREBASE_APPCHECK_SITE_KEY: 'site-key-placeholder-for-test',
  VITE_FIREBASE_USE_EMULATORS: 'true',
}

describe('Firebase configuration boundary', () => {
  it('does not initialize when required values are absent', () => {
    const status = getFirebaseConfigurationStatus({})
    expect(status.isConfigured).toBe(false)
    expect(status.missingKeys).toHaveLength(6)
    expect(status.appCheckReady).toBe(false)
  })

  it('accepts a complete non-placeholder configuration and preserves emulator intent', () => {
    const status = getFirebaseConfigurationStatus(completeEnv)
    expect(status.isConfigured).toBe(true)
    expect(status.hasPlaceholders).toBe(false)
    expect(status.appCheckReady).toBe(true)
    expect(status.useEmulators).toBe(true)
  })

  it('maps only approved client configuration keys into Firebase options', () => {
    expect(getFirebaseOptions(completeEnv)).toEqual({
      apiKey: completeEnv.VITE_FIREBASE_API_KEY,
      authDomain: completeEnv.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: completeEnv.VITE_FIREBASE_PROJECT_ID,
      storageBucket: completeEnv.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: completeEnv.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: completeEnv.VITE_FIREBASE_APP_ID,
    })
  })

  it('uses safe local emulator defaults and accepts explicit ports', () => {
    expect(getFirebaseEmulatorOptions({})).toEqual({
      host: '127.0.0.1',
      authPort: 9099,
      firestorePort: 8080,
      storagePort: 9199,
      functionsPort: 5001,
    })
    expect(getFirebaseEmulatorOptions({
      VITE_FIREBASE_EMULATOR_HOST: 'localhost',
      VITE_FIREBASE_AUTH_EMULATOR_PORT: '19099',
      VITE_FIREBASE_FIRESTORE_EMULATOR_PORT: '18080',
      VITE_FIREBASE_STORAGE_EMULATOR_PORT: '19199',
    })).toEqual({ host: 'localhost', authPort: 19099, firestorePort: 18080, storagePort: 19199, functionsPort: 5001 })
  })
})
