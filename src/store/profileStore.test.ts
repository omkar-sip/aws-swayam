import { beforeEach, describe, expect, it } from 'vitest'
import { useProfileStore } from './profileStore'

describe('profileStore editability', () => {
  beforeEach(() => {
    useProfileStore.getState().resetProfile()
  })

  it('updates personal details and optional health info', () => {
    const store = useProfileStore.getState()
    store.updatePersonal({ preferredName: 'Asha', preferredLanguage: 'Marathi', age: '74' })
    store.updateHealth({ allergies: 'Peanuts', mobility: 'Uses walking stick' })

    const updated = useProfileStore.getState()
    expect(updated.preferredName).toBe('Asha')
    expect(updated.preferredLanguage).toBe('Marathi')
    expect(updated.age).toBe('74')
    expect(updated.allergies).toBe('Peanuts')
    expect(updated.mobility).toBe('Uses walking stick')
  })

  it('adds, edits, toggles, and removes reminders and pauses all routine reminders', () => {
    const store = useProfileStore.getState()
    store.addReminder({ name: 'Herbal tea', time: '4:00 PM', frequency: 'Daily', category: 'hydration', active: true })

    let state = useProfileStore.getState()
    const added = state.reminders.find((r) => r.name === 'Herbal tea')
    expect(added).toBeDefined()
    if (!added) return

    store.updateReminder(added.id, { time: '4:30 PM' })
    store.toggleReminder(added.id)
    expect(useProfileStore.getState().reminders.find((r) => r.id === added.id)?.active).toBe(false)
    expect(useProfileStore.getState().reminders.find((r) => r.id === added.id)?.time).toBe('4:30 PM')

    store.toggleAllRemindersPaused()
    state = useProfileStore.getState()
    expect(state.remindersPaused).toBe(true)
    expect(state.reminders.every((r) => !r.active)).toBe(true)

    store.removeReminder(added.id)
    expect(useProfileStore.getState().reminders.some((r) => r.id === added.id)).toBe(false)
  })

  it('manages guardian connections and sharing permissions with revocation', () => {
    const store = useProfileStore.getState()
    store.addGuardian({ name: 'Meera', relationship: 'Niece', role: 'primary', connected: true })
    store.toggleSharingPermission('mood-trends')

    let state = useProfileStore.getState()
    const meera = state.guardians.find((g) => g.name === 'Meera')
    expect(meera?.role).toBe('primary')
    expect(state.guardians.find((g) => g.name === 'Ananya')?.role).toBe('family')
    expect(state.sharingPermissions.find((sp) => sp.key === 'mood-trends')?.allowed).toBe(false)

    store.revokeAllGuardianSharing()
    state = useProfileStore.getState()
    expect(state.sharingPermissions.every((sp) => !sp.allowed)).toBe(true)
    expect(state.guardians.find((g) => g.name === 'Meera')?.connected).toBe(false)
  })

  it('reorders, adds, and removes activities', () => {
    const store = useProfileStore.getState()
    const firstId = useProfileStore.getState().activities[0].id
    store.moveActivity(firstId, 'down')
    expect(useProfileStore.getState().activities[1].id).toBe(firstId)

    store.addActivity('Wrist Circles', '00:25')
    const added = useProfileStore.getState().activities.find((a) => a.name === 'Wrist Circles')
    expect(added?.duration).toBe('00:25')
    if (added) {
      store.removeActivity(added.id)
      expect(useProfileStore.getState().activities.some((a) => a.id === added.id)).toBe(false)
    }
  })
})
