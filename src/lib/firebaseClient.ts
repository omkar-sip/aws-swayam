import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions'
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage'

export const firebaseEnvKeys = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const

export type FirebaseEnv = Partial<Record<(typeof firebaseEnvKeys)[number], string>> & {
  VITE_FIREBASE_APPCHECK_SITE_KEY?: string
  VITE_FIREBASE_APPCHECK_ENABLED?: string
  VITE_FIREBASE_APPCHECK_DEBUG_TOKEN?: string
  VITE_FIREBASE_USE_EMULATORS?: string
  VITE_FIREBASE_EMULATOR_HOST?: string
  VITE_FIREBASE_AUTH_EMULATOR_PORT?: string
  VITE_FIREBASE_FIRESTORE_EMULATOR_PORT?: string
  VITE_FIREBASE_STORAGE_EMULATOR_PORT?: string
  VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT?: string
}

export type FirebaseEmulatorOptions = {
  host: string
  authPort: number
  firestorePort: number
  storagePort: number
  functionsPort: number
}

export type FirebaseConfigurationStatus = {
  missingKeys: string[]
  hasPlaceholders: boolean
  appCheckReady: boolean
  useEmulators: boolean
  isConfigured: boolean
}

export type FirebaseServices = {
  app: FirebaseApp
  auth: Auth
  db: Firestore
  storage: FirebaseStorage
  functions: Functions
}

const placeholderValues = new Set(['', 'replace-me', 'your-project-id', 'your-api-key'])

function valueOf(env: FirebaseEnv, key: string): string {
  return env[key as keyof FirebaseEnv]?.trim() ?? ''
}

function isTrue(value: string): boolean {
  return value.toLowerCase() === 'true'
}

export function getFirebaseOptions(env: FirebaseEnv): FirebaseOptions {
  return {
    apiKey: valueOf(env, 'VITE_FIREBASE_API_KEY'),
    authDomain: valueOf(env, 'VITE_FIREBASE_AUTH_DOMAIN'),
    projectId: valueOf(env, 'VITE_FIREBASE_PROJECT_ID'),
    storageBucket: valueOf(env, 'VITE_FIREBASE_STORAGE_BUCKET'),
    messagingSenderId: valueOf(env, 'VITE_FIREBASE_MESSAGING_SENDER_ID'),
    appId: valueOf(env, 'VITE_FIREBASE_APP_ID'),
  }
}

export function getFirebaseConfigurationStatus(env: FirebaseEnv): FirebaseConfigurationStatus {
  const options = getFirebaseOptions(env)
  const optionValues = Object.values(options)
  const missingKeys = firebaseEnvKeys.filter((key) => placeholderValues.has(valueOf(env, key)))
  const hasPlaceholders = optionValues.some((value) => placeholderValues.has(value))
  const appCheckReady = !placeholderValues.has(valueOf(env, 'VITE_FIREBASE_APPCHECK_SITE_KEY'))
  const useEmulators = isTrue(valueOf(env, 'VITE_FIREBASE_USE_EMULATORS'))

  return {
    missingKeys,
    hasPlaceholders,
    appCheckReady,
    useEmulators,
    isConfigured: missingKeys.length === 0,
  }
}

function initializeConfiguredAppCheck(app: FirebaseApp, env: FirebaseEnv, status: FirebaseConfigurationStatus): void {
  const siteKey = valueOf(env, 'VITE_FIREBASE_APPCHECK_SITE_KEY')
  const debugToken = valueOf(env, 'VITE_FIREBASE_APPCHECK_DEBUG_TOKEN')
  const enabled = isTrue(valueOf(env, 'VITE_FIREBASE_APPCHECK_ENABLED'))

  // App Check is intentionally opt-in and never initialized for emulator sessions.
  if (!enabled || status.useEmulators || !status.appCheckReady || typeof window === 'undefined') return

  if (debugToken) {
    ;(globalThis as typeof globalThis & { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken
  }

  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  })
}

export function getFirebaseEmulatorOptions(env: FirebaseEnv): FirebaseEmulatorOptions {
  const port = (key: keyof FirebaseEnv, fallback: number) => {
    const parsed = Number(valueOf(env, key))
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
  }

  return {
    host: valueOf(env, 'VITE_FIREBASE_EMULATOR_HOST') || '127.0.0.1',
    authPort: port('VITE_FIREBASE_AUTH_EMULATOR_PORT', 9099),
    firestorePort: port('VITE_FIREBASE_FIRESTORE_EMULATOR_PORT', 8080),
    storagePort: port('VITE_FIREBASE_STORAGE_EMULATOR_PORT', 9199),
    functionsPort: port('VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT', 5001),
  }
}

function connectToEmulators(services: FirebaseServices, env: FirebaseEnv): void {
  const { host, authPort, firestorePort, storagePort, functionsPort } = getFirebaseEmulatorOptions(env)
  connectAuthEmulator(services.auth, `http://${host}:${authPort}`, { disableWarnings: true })
  connectFirestoreEmulator(services.db, host, firestorePort)
  connectStorageEmulator(services.storage, host, storagePort)
  connectFunctionsEmulator(services.functions, host, functionsPort)
}

export function createFirebaseServices(env: FirebaseEnv): FirebaseServices | null {
  const status = getFirebaseConfigurationStatus(env)
  if (!status.isConfigured) return null

  const app = getApps().find((candidate) => candidate.name === '[DEFAULT]') ?? initializeApp(getFirebaseOptions(env))
  initializeConfiguredAppCheck(app, env, status)
  const services = { app, auth: getAuth(app), db: getFirestore(app), storage: getStorage(app), functions: getFunctions(app, 'asia-south1') }
  if (status.useEmulators) connectToEmulators(services, env)
  return services
}

// This remains null in the repository until .env.local contains approved project values.
export const firebaseServices = createFirebaseServices(import.meta.env as FirebaseEnv)
