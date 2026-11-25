import { doc, getDoc } from 'firebase/firestore'
import { httpsCallable } from 'firebase/functions'
import { firebaseServices } from './firebaseClient'

export type RequestedRole = 'senior' | 'guardian'
export type ConsentScopes = {
  checkins: boolean
  reminders: boolean
  documents: boolean
  transcripts: boolean
}

export type RoleRequest = {
  userId: string
  requestedRole: RequestedRole
  guardianInviteId: string | null
  status: 'pending' | 'approved' | 'rejected'
}

function requireServices() {
  if (!firebaseServices) throw new Error('Firebase is not configured for this environment.')
  const user = firebaseServices.auth.currentUser
  if (!user) throw new Error('Please sign in before requesting account access.')
  return { db: firebaseServices.db, functions: firebaseServices.functions, user }
}

export async function getMyRoleRequest(): Promise<RoleRequest | null> {
  const { db, user } = requireServices()
  const snapshot = await getDoc(doc(db, 'roleRequests', user.uid))
  return snapshot.exists() ? snapshot.data() as RoleRequest : null
}

export async function submitRoleRequest(requestedRole: RequestedRole, guardianInviteId?: string): Promise<void> {
  const { functions } = requireServices()
  const requestRole = httpsCallable<{ requestedRole: RequestedRole; guardianInviteId?: string }, { status: string; role: string }>(functions, 'requestRole')
  await requestRole({ requestedRole, guardianInviteId: guardianInviteId?.trim() || undefined })
}

export async function createGuardianInvite(scopes: ConsentScopes, requestId = crypto.randomUUID()) {
  if (!firebaseServices) throw new Error('Firebase is not configured for this environment.')
  const callable = httpsCallable<{ scopes: ConsentScopes; requestId: string }, { inviteCode: string; expiresInDays: number }>(firebaseServices.functions, 'createGuardianInvite')
  return callable({ scopes, requestId })
}

export async function revokeGuardianInvite(inviteCode: string): Promise<void> {
  if (!firebaseServices) throw new Error('Firebase is not configured for this environment.')
  const [inviteId] = inviteCode.trim().split('.')
  if (!inviteId) throw new Error('The invitation reference is missing.')
  const callable = httpsCallable<{ inviteId: string }, { status: string; inviteId: string }>(firebaseServices.functions, 'revokeGuardianInvite')
  await callable({ inviteId })
}
