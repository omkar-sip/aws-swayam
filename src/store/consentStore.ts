import { create } from 'zustand'
import { createGuardianInvite, revokeGuardianInvite, type ConsentScopes } from '../lib/roleRequests'

type ConsentStatus = 'idle' | 'creating' | 'created' | 'revoking' | 'error'

type ConsentStore = {
  scopes: ConsentScopes
  inviteCode: string
  expiresInDays: number | null
  status: ConsentStatus
  error: string
  setScope: (scope: keyof ConsentScopes, enabled: boolean) => void
  createInvite: () => Promise<void>
  revokeInvite: () => Promise<void>
  clearInvite: () => void
}

export const useConsentStore = create<ConsentStore>((set, get) => ({
  scopes: { checkins: false, reminders: false, documents: false, transcripts: false },
  inviteCode: '',
  expiresInDays: null,
  status: 'idle',
  error: '',
  setScope: (scope, enabled) => set((state) => ({ scopes: { ...state.scopes, [scope]: enabled }, status: 'idle', error: '' })),
  createInvite: async () => {
    const scopes = get().scopes
    if (!Object.values(scopes).some(Boolean)) {
      set({ status: 'error', error: 'Choose at least one sharing purpose before creating an invitation.' })
      return
    }
    set({ status: 'creating', error: '', inviteCode: '' })
    try {
      const result = await createGuardianInvite(scopes)
      set({ status: 'created', inviteCode: result.data.inviteCode, expiresInDays: result.data.expiresInDays })
    } catch (error) {
      set({ status: 'error', error: error instanceof Error ? error.message : 'The invitation could not be created.' })
    }
  },
  revokeInvite: async () => {
    const inviteCode = get().inviteCode
    if (!inviteCode) return
    set({ status: 'revoking', error: '' })
    try {
      await revokeGuardianInvite(inviteCode)
      set({ inviteCode: '', expiresInDays: null, status: 'idle' })
    } catch (error) {
      set({ status: 'error', error: error instanceof Error ? error.message : 'The invitation could not be revoked.' })
    }
  },
  clearInvite: () => set({ inviteCode: '', expiresInDays: null, status: 'idle', error: '' }),
}))
