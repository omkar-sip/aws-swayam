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

export function createEmailAccount(email: string, password: string) {
  return createUserWithEmailAndPassword(requireAuth(), email.trim(), password).then(async (credential) => {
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

export function createPhoneVerifier(container: HTMLElement): RecaptchaVerifier {
  return new RecaptchaVerifier(requireAuth(), container, { size: 'invisible' })
}

export function requestPhoneCode(phoneNumber: string, verifier: RecaptchaVerifier): Promise<ConfirmationResult> {
  return signInWithPhoneNumber(requireAuth(), phoneNumber.trim(), verifier)
}

export function verifyPhoneCode(result: ConfirmationResult, code: string) {
  return result.confirm(code.trim())
}

export function signOutOfSwayam() {
  return signOut(requireAuth())
}
