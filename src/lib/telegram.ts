import { httpsCallable } from 'firebase/functions'
import { firebaseServices } from './firebaseClient'

export type TelegramStatus = {
  connected: boolean
  requiresGuardianRole: boolean
  role: string
  username: string | null
  linkedAt: string | null
}

export type TelegramLinkResult = {
  deepLink: string
  botUsername: string
  expiresInSeconds: number
}

function requireFunctions() {
  if (!firebaseServices) {
    throw new Error('Firebase is not configured for this environment.')
  }
  return firebaseServices.functions
}

export async function getTelegramStatus(): Promise<TelegramStatus> {
  const callable = httpsCallable<Record<string, never>, TelegramStatus>(requireFunctions(), 'getTelegramStatus')
  const response = await callable({})
  return response.data
}

export async function createTelegramLinkToken(): Promise<TelegramLinkResult> {
  const callable = httpsCallable<Record<string, never>, TelegramLinkResult>(requireFunctions(), 'createTelegramLinkToken')
  const response = await callable({})
  return response.data
}

export async function disconnectTelegram(): Promise<{ connected: boolean }> {
  const callable = httpsCallable<Record<string, never>, { connected: boolean }>(requireFunctions(), 'disconnectTelegram')
  const response = await callable({})
  return response.data
}

export async function sendTelegramTestNotification(): Promise<{ sent: boolean; actionId: string }> {
  const callable = httpsCallable<Record<string, never>, { sent: boolean; actionId: string }>(
    requireFunctions(),
    'sendTelegramTestNotification',
  )
  const response = await callable({})
  return response.data
}
