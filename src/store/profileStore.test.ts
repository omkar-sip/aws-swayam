import { beforeEach, describe, expect, it } from 'vitest'
import { formatDurationSeconds, parseDurationSeconds, useProfileStore } from './profileStore'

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

  it('records Completed, Not Completed, and Remind Later responses across all 6 categories', () => {
    const store = useProfileStore.getState()
    const categories = ['hydration', 'meals', 'medication', 'activity', 'appointments', 'sleep'] as const
    for (const cat of categories) {
      store.addReminder({ name: `${cat} item`, time: '10:00 AM', frequency: 'Daily', category: cat, active: true })
    }
    const items = useProfileStore.getState().reminders
    const hydrationItem = items.find((r) => r.category === 'hydration' && r.name === 'hydration item')!
    const mealsItem = items.find((r) => r.category === 'meals')!
    const sleepItem = items.find((r) => r.category === 'sleep')!

    const prevAck = useProfileStore.getState().wellbeing.remindersAcknowledged
    store.respondToReminder(hydrationItem.id, 'completed')
    store.respondToReminder(mealsItem.id, 'not_completed')
    store.respondToReminder(sleepItem.id, 'snoozed', 15)

    const updated = useProfileStore.getState()
    expect(updated.reminders.find((r) => r.id === hydrationItem.id)?.lastResponse).toBe('completed')
    expect(updated.reminders.find((r) => r.id === mealsItem.id)?.lastResponse).toBe('not_completed')
    expect(updated.reminders.find((r) => r.id === sleepItem.id)?.lastResponse).toBe('snoozed')
    expect(updated.reminders.find((r) => r.id === sleepItem.id)?.snoozeUntilMillis).toBeGreaterThan(Date.now())
    expect(updated.wellbeing.remindersAcknowledged).toBe(prevAck + 1)
    expect(updated.reminderHistory.length).toBeGreaterThanOrEqual(3)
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

  it('ships four exercises backed by looping .gif demos with steps and reorders, adds, and removes activities', () => {
    const store = useProfileStore.getState()
    expect(store.activities).toHaveLength(4)
    expect(
      store.activities.every(
        (a) => a.mediaUrl?.endsWith('.gif') && !a.videoPlaceholder && (a.steps?.length ?? 0) >= 3,
      ),
    ).toBe(true)

    const firstId = useProfileStore.getState().activities[0].id
    store.moveActivity(firstId, 'down')
    expect(useProfileStore.getState().activities[1].id).toBe(firstId)

    store.addActivity('Wrist Circles', '00:25')
    const added = useProfileStore.getState().activities.find((a) => a.name === 'Wrist Circles')
    expect(added?.duration).toBe('00:25')
    expect(added?.videoPlaceholder).toBe(true)
    if (added) {
      store.removeActivity(added.id)
      expect(useProfileStore.getState().activities.some((a) => a.id === added.id)).toBe(false)
    }
  })

  it('parses and formats exercise timer durations', () => {
    expect(parseDurationSeconds('00:30')).toBe(30)
    expect(parseDurationSeconds('01:15')).toBe(75)
    expect(parseDurationSeconds('45')).toBe(45)
    expect(parseDurationSeconds('')).toBe(30)
    expect(formatDurationSeconds(75)).toBe('01:15')
    expect(formatDurationSeconds(0)).toBe('00:00')
  })
})
