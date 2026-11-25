import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  type ConfirmationResult,
  type User,
} from 'firebase/auth'
import { firebaseServices } from './firebaseClient'

export type SwayamRole = 'senior' | 'guardian' | 'support' | 'unassigned'

export type AuthSession = {
  user: User
  role: SwayamRole
  emailVerified: boolean
}

function requireAuth() {
  if (!firebaseServices) throw new Error('Firebase authentication is not configured for this environment.')
  return firebaseServices.auth
}

export function roleFromClaims(claims: Record<string, unknown>): SwayamRole {
  const role = claims.role
  return role === 'senior' || role === 'guardian' || role === 'support' ? role : 'unassigned'
}

async function toSession(user: User): Promise<AuthSession> {
  const token = await user.getIdTokenResult()
  return { user, role: roleFromClaims(token.claims), emailVerified: user.emailVerified }
}

export async function refreshCurrentAuthSession(): Promise<AuthSession | null> {
  if (!firebaseServices?.auth.currentUser) return null
  const user = firebaseServices.auth.currentUser
  await user.getIdToken(true)
  return toSession(user)
}

export function subscribeToAuthSession(onSession: (session: AuthSession | null) => void, onError: (error: Error) => void): () => void {
  if (!firebaseServices) {
    onSession(null)
    return () => undefined
  }

  return onAuthStateChanged(firebaseServices.auth, (user) => {
    if (!user) {
      onSession(null)
      return
    }
    void toSession(user).then(onSession).catch((error: unknown) => onError(error instanceof Error ? error : new Error('Unable to read the signed-in session.')))
  }, onError)
}

export function signInWithGoogle() {
  return signInWithPopup(requireAuth(), new GoogleAuthProvider())
}

export function signInWithEmail(email: string, password: string) {
  return signInWithEmailAndPassword(requireAuth(), email.trim(), password)
}

export function createEmailAccount(email: string, password: string, fullName?: string) {
  return createUserWithEmailAndPassword(requireAuth(), email.trim(), password).then(async (credential) => {
    if (fullName?.trim()) {
      await updateProfile(credential.user, { displayName: fullName.trim() })
    }
    await sendEmailVerification(credential.user)
    return credential
  })
}

export function sendPasswordReset(email: string) {
  return sendPasswordResetEmail(requireAuth(), email.trim())
}

export function resendVerificationEmail() {
  const user = requireAuth().currentUser
  if (!user) throw new Error('Please sign in before requesting email verification.')
  return sendEmailVerification(user)
}

export function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '').trim()
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`
  return cleaned
}

export function createPhoneVerifier(container: HTMLElement): RecaptchaVerifier {
  return new RecaptchaVerifier(requireAuth(), container, { size: 'invisible' })
}

export async function requestPhoneCode(phoneNumber: string, verifier: RecaptchaVerifier): Promise<ConfirmationResult> {
  const normalized = normalizePhoneNumber(phoneNumber)
  if (!/^\+[1-9]\d{6,14}$/.test(normalized)) {
    throw new Error('Enter a valid phone number with country code, e.g. +91 98765 43210.')
  }
  try {
    return await signInWithPhoneNumber(requireAuth(), normalized, verifier)
  } catch (error: unknown) {
    const code = (error as { code?: string })?.code ?? ''
    if (code === 'auth/billing-not-enabled') {
      throw new Error('Live SMS is disabled on this Firebase plan. Use a configured test phone number (e.g. +91 94839 37558) or sign in with Google / Email.')
    }
    if (code === 'auth/invalid-phone-number') {
      throw new Error('Enter a valid phone number with country code, e.g. +91 98765 43210.')
    }
    if (code === 'auth/too-many-requests') {
      throw new Error('Too many SMS attempts. Please wait a bit or sign in with Google / Email.')
    }
    throw error
  }
}

export function verifyPhoneCode(result: ConfirmationResult, code: string) {
  return result.confirm(code.trim())
}

export function signOutOfSwayam() {
  return signOut(requireAuth())
}
