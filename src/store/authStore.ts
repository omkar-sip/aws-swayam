import { create } from 'zustand'
import type { AuthSession } from '../lib/auth'
import type { RequestedRole, RoleRequest } from '../lib/roleRequests'

type AuthStatus = 'loading' | 'signed-out' | 'signed-in' | 'error'
type RoleRequestStatus = 'idle' | 'loading' | 'submitting' | 'submitted' | 'error'

type AuthStore = {
  session: AuthSession | null
  authStatus: AuthStatus
  authError: string
  requestedRole: RequestedRole | null
  guardianInviteId: string
  roleRequest: RoleRequest | null
  roleRequestStatus: RoleRequestStatus
  setSession: (session: AuthSession | null) => void
  setAuthError: (message: string) => void
  clearAuthError: () => void
  setRequestedRole: (role: RequestedRole | null) => void
  setGuardianInviteId: (inviteId: string) => void
  setRoleRequest: (request: RoleRequest | null) => void
  setRoleRequestStatus: (status: RoleRequestStatus) => void
  clearAuth: () => void
}

export const useAuthStore = create<AuthStore>((set) => ({
  session: null,
  authStatus: 'loading',
  authError: '',
  requestedRole: null,
  guardianInviteId: '',
  roleRequest: null,
  roleRequestStatus: 'idle',
  setSession: (session) => set({ session, authStatus: session ? 'signed-in' : 'signed-out', authError: '', ...(session ? {} : { roleRequest: null, roleRequestStatus: 'idle' }) }),
  setAuthError: (authError) => set({ authError, authStatus: 'error' }),
  clearAuthError: () => set({ authError: '' }),
  setRequestedRole: (requestedRole) => set({ requestedRole }),
  setGuardianInviteId: (guardianInviteId) => set({ guardianInviteId }),
  setRoleRequest: (roleRequest) => set({ roleRequest }),
  setRoleRequestStatus: (roleRequestStatus) => set({ roleRequestStatus }),
  clearAuth: () => set({ session: null, authStatus: 'signed-out', authError: '', requestedRole: null, guardianInviteId: '', roleRequest: null, roleRequestStatus: 'idle' }),
}))
