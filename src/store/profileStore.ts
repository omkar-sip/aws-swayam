import { create } from 'zustand'

/* ── Types ── */

export type ProfileSection =
  | 'main'
  | 'personal'
  | 'routine'
  | 'reminders'
  | 'wellbeing'
  | 'health'
  | 'guardians'
  | 'aiPrefs'
  | 'privacy'
  | 'accessibility'
  | 'activities'
  | 'history'
  | 'settings'

export type SpeechSpeed = 'slow' | 'normal'
export type ResponseStyle = 'short' | 'detailed'
export type ReminderTone = 'gentle' | 'cheerful' | 'calm'
export type InteractionMode = 'voice' | 'voice-text'
export type TextSize = 'medium' | 'large' | 'extra-large'

export interface RoutineEntry {
  label: string
  time: string
}

export interface Reminder {
  id: string
  name: string
  time: string
  frequency: string
  category: 'hydration' | 'meals' | 'medication' | 'activity' | 'appointments' | 'sleep' | 'other'
  active: boolean
  description?: string
  timezone?: string
  dosageConfirmed?: boolean
  snoozeUntilMillis?: number | null
  lastResponse?: 'pending' | 'completed' | 'not_completed' | 'snoozed' | 'unanswered'
  lastOccurrenceId?: string | null
}

export interface ReminderHistoryEntry {
  id: string
  reminderId: string
  title: string
  category: Reminder['category']
  response: 'completed' | 'not_completed' | 'snoozed'
  timestamp: number
}

export interface Guardian {
  id: string
  name: string
  relationship: string
  role: 'primary' | 'family'
  connected: boolean
  photoUrl?: string
}

export type SharingPermission = {
  key: string
  label: string
  allowed: boolean
}

export interface WellbeingSummary {
  weekMood: string
  moodTrendDays: number
  dailyCheckins: number
  remindersAcknowledged: number
}

export interface Activity {
  id: string
  name: string
  duration: string
  mediaUrl?: string
  steps?: string[]
  videoPlaceholder: boolean
}

export function parseDurationSeconds(duration: string): number {
  const trimmed = duration.trim()
  const match = trimmed.match(/^(\d{1,2}):(\d{2})$/)
  if (match) {
    const mins = Number(match[1])
    const secs = Number(match[2])
    const total = mins * 60 + secs
    return total > 0 ? total : 30
  }
  const numeric = Number(trimmed)
  if (Number.isFinite(numeric) && numeric > 0) {
    return Math.round(numeric)
  }
  return 30
}

export function formatDurationSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(clamped / 60)
  const secs = clamped % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export interface NotificationSettings {
  medicationReminders: boolean
  dailyCheckins: boolean
  quietHours: boolean
  soundAndVibration: boolean
}

export interface AppPermissionSettings {
  microphone: boolean
  camera: boolean
  autoListening: boolean
}

const defaultRoutine: RoutineEntry[] = [
  { label: 'Wake-up time', time: '7:00 AM' },
  { label: 'Sleep time', time: '9:30 PM' },
  { label: 'Breakfast', time: '8:00 AM' },
  { label: 'Daily walk', time: '6:30 AM' },
]

const initialDemoData = {
  fullName: 'Ramesh Kumar',
  preferredName: 'Ramesh',
  age: '72',
  gender: '',
  phoneNumber: '+91 98765 00000',
  preferredLanguage: 'Kannada',
  secondaryLanguages: ['English', 'Hindi'],
  profileCreatedOn: 'November 2026',

  routine: defaultRoutine,
  remindersPaused: false,

  reminders: [
    { id: 'r1', name: 'Medication', time: '8:00 AM', frequency: 'Daily', category: 'medication' as const, active: true, dosageConfirmed: true },
    { id: 'r2', name: 'Drink water', time: '', frequency: 'Every 2 hours', category: 'hydration' as const, active: true },
    { id: 'r3', name: 'Morning walk', time: '6:30 AM', frequency: 'Daily', category: 'activity' as const, active: true },
  ],
  reminderHistory: [],

  conversationStyle: 'Friendly and calm',
  emotionalCheckinFreq: 'Once in the morning, once in evening',
  topicsEnjoyed: ['Music', 'Gardening', 'Family', 'Stories'],
  activitiesEnjoyed: ['Walking', 'Reading', 'Devotional songs'],
  socialPref: 'Likes speaking with family in the evening',
  comfortPref: 'Speak slowly, use simple sentences',
  aiPersonality: 'Warm, patient, cheerful',
  personalNotes: 'I enjoy talking about my grandchildren',

  allergies: '',
  healthConditions: '',
  mobility: '',
  dietaryPrefs: '',
  doctorContact: '',
  emergencyContact: '',
  accessibilityNeeds: '',

  guardians: [
    { id: 'g1', name: 'Ananya', relationship: 'Daughter', role: 'primary' as const, connected: true },
    { id: 'g2', name: 'Rahul', relationship: 'Son', role: 'family' as const, connected: true },
  ],

  wellbeing: {
    weekMood: 'Mostly happy',
    moodTrendDays: 5,
    dailyCheckins: 12,
    remindersAcknowledged: 8,
  },

  sharingPermissions: [
    { key: 'wellbeing-summary', label: 'Daily well-being summary', allowed: true },
    { key: 'mood-trends', label: 'Mood trends', allowed: true },
    { key: 'reminder-status', label: 'Reminder status', allowed: true },
    { key: 'private-conversations', label: 'Private conversations', allowed: false },
    { key: 'voice-recordings', label: 'Voice recordings', allowed: false },
  ],

  speechSpeed: 'slow' as SpeechSpeed,
  textSize: 'large' as TextSize,
  interactionMode: 'voice' as InteractionMode,
  responseStyle: 'short' as ResponseStyle,
  reminderTone: 'gentle' as ReminderTone,
  repeatInstructions: true,

  activities: [
    {
      id: 'a1',
      name: 'Seated Belly Breathing',
      duration: '00:30',
      mediaUrl: '/activities/seated-belly-breathing.gif',
      steps: [
        'Sit upright, eyes closed.',
        'Place hands on belly.',
        'Inhale slowly, exhale gently.',
      ],
      videoPlaceholder: false,
    },
    {
      id: 'a2',
      name: 'Seated Overhead Arm Raises',
      duration: '00:30',
      mediaUrl: '/activities/seated-overhead-arm-raises.gif',
      steps: [
        'Sit tall, arms down.',
        'Raise arms wide overhead.',
        'Lower slowly to sides.',
      ],
      videoPlaceholder: false,
    },
    {
      id: 'a3',
      name: 'Chair-Supported Calf Raises',
      duration: '00:30',
      mediaUrl: '/activities/chair-supported-calf-raises.gif',
      steps: [
        'Stand behind chair, hold back.',
        'Lift heels onto toes.',
        'Lower heels slowly down.',
      ],
      videoPlaceholder: false,
    },
    {
      id: 'a4',
      name: 'Chair Sit-to-Stand',
      duration: '00:30',
      mediaUrl: '/activities/chair-sit-to-stand.gif',
      steps: [
        'Sit forward, hands on thighs.',
        'Lean forward and stand tall.',
        'Bend knees slowly to sit.',
      ],
      videoPlaceholder: false,
    },
  ],

  notifications: {
    medicationReminders: true,
    dailyCheckins: true,
    quietHours: true,
    soundAndVibration: true,
  },

  appPermissions: {
    microphone: true,
    camera: true,
    autoListening: false,
  },
}

/* ── Store ── */
interface ProfileState {
  section: ProfileSection
  setSection: (s: ProfileSection) => void

  /* Personal */
  fullName: string
  preferredName: string
  age: string
  gender: string
  phoneNumber: string
  preferredLanguage: string
  secondaryLanguages: string[]
  profileCreatedOn: string

  /* Routine */
  routine: RoutineEntry[]
  remindersPaused: boolean

  /* Reminders */
  reminders: Reminder[]

  /* Well-being prefs */
  conversationStyle: string
  emotionalCheckinFreq: string
  topicsEnjoyed: string[]
  activitiesEnjoyed: string[]
  socialPref: string
  comfortPref: string
  aiPersonality: string
  personalNotes: string

  /* Health (optional) */
  allergies: string
  healthConditions: string
  mobility: string
  dietaryPrefs: string
  doctorContact: string
  emergencyContact: string
  accessibilityNeeds: string

  /* Guardians */
  guardians: Guardian[]

  /* Well-being summary */
  wellbeing: WellbeingSummary

  /* Privacy sharing */
  sharingPermissions: SharingPermission[]

  /* Accessibility / AI prefs */
  speechSpeed: SpeechSpeed
  textSize: TextSize
  interactionMode: InteractionMode
  responseStyle: ResponseStyle
  reminderTone: ReminderTone
  repeatInstructions: boolean

  /* Activities */
  activities: Activity[]

  /* App settings */
  notifications: NotificationSettings
  appPermissions: AppPermissionSettings

  /* Actions */
  updatePersonal: (patch: Partial<Pick<ProfileState, 'fullName' | 'preferredName' | 'age' | 'gender' | 'preferredLanguage' | 'secondaryLanguages' | 'phoneNumber'>>) => void
  updateRoutine: (routine: RoutineEntry[]) => void
  resetRoutine: () => void
  toggleAllRemindersPaused: () => void
  addReminder: (reminder: Omit<Reminder, 'id'>) => void
  updateReminder: (id: string, patch: Partial<Omit<Reminder, 'id'>>) => void
  toggleReminder: (id: string) => void
  removeReminder: (id: string) => void
  respondToReminder: (id: string, response: 'completed' | 'not_completed' | 'snoozed', snoozeMinutes?: number) => void
  reminderHistory: ReminderHistoryEntry[]
  updateWellbeingPrefs: (patch: Partial<Pick<ProfileState, 'conversationStyle' | 'emotionalCheckinFreq' | 'topicsEnjoyed' | 'activitiesEnjoyed' | 'socialPref' | 'comfortPref' | 'aiPersonality' | 'personalNotes'>>) => void
  updateHealth: (patch: Partial<Pick<ProfileState, 'allergies' | 'healthConditions' | 'mobility' | 'dietaryPrefs' | 'doctorContact' | 'emergencyContact' | 'accessibilityNeeds'>>) => void
  addGuardian: (guardian: Omit<Guardian, 'id'>) => void
  toggleGuardianConnection: (id: string) => void
  setPrimaryGuardian: (id: string) => void
  removeGuardian: (id: string) => void
  updateAIPrefs: (patch: Partial<Pick<ProfileState, 'conversationStyle' | 'aiPersonality' | 'speechSpeed' | 'textSize' | 'interactionMode' | 'responseStyle' | 'reminderTone' | 'repeatInstructions' | 'preferredLanguage'>>) => void
  toggleSharingPermission: (key: string) => void
  revokeAllGuardianSharing: () => void
  addActivity: (name: string, duration: string) => void
  moveActivity: (id: string, direction: 'up' | 'down') => void
  removeActivity: (id: string) => void
  updateNotifications: (patch: Partial<NotificationSettings>) => void
  updateAppPermissions: (patch: Partial<AppPermissionSettings>) => void
  resetProfile: () => void
}

export const useProfileStore = create<ProfileState>((set) => ({
  section: 'main',
  setSection: (section) => set({ section }),

  ...initialDemoData,

  updatePersonal: (patch) => set((state) => ({ ...state, ...patch })),

  updateRoutine: (routine) => set({ routine }),
  resetRoutine: () => set({ routine: defaultRoutine.map((item) => ({ ...item })) }),
  toggleAllRemindersPaused: () =>
    set((state) => {
      const nextPaused = !state.remindersPaused
      return {
        remindersPaused: nextPaused,
        reminders: state.reminders.map((r) => ({ ...r, active: !nextPaused })),
      }
    }),

  addReminder: (reminder) =>
    set((state) => ({
      reminders: [
        ...state.reminders,
        { ...reminder, id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` },
      ],
      remindersPaused: reminder.active ? false : state.remindersPaused,
    })),

  updateReminder: (id, patch) =>
    set((state) => ({
      reminders: state.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    })),

  toggleReminder: (id) =>
    set((state) => {
      const reminders = state.reminders.map((r) => (r.id === id ? { ...r, active: !r.active } : r))
      return {
        reminders,
        remindersPaused: reminders.length > 0 && reminders.every((r) => !r.active),
      }
    }),

  removeReminder: (id) =>
    set((state) => ({
      reminders: state.reminders.filter((r) => r.id !== id),
    })),

  respondToReminder: (id, response, snoozeMinutes = 15) =>
    set((state) => {
      const now = Date.now()
      const target = state.reminders.find((r) => r.id === id)
      const reminders = state.reminders.map((r) => {
        if (r.id !== id) return r
        return {
          ...r,
          lastResponse: response,
          snoozeUntilMillis: response === 'snoozed' ? now + snoozeMinutes * 60 * 1000 : null,
        }
      })
      const historyEntry: ReminderHistoryEntry | null = target
        ? {
            id: `rh-${now}-${Math.random().toString(36).slice(2, 6)}`,
            reminderId: id,
            title: target.name,
            category: target.category,
            response,
            timestamp: now,
          }
        : null
      return {
        reminders,
        reminderHistory: historyEntry ? [historyEntry, ...state.reminderHistory].slice(0, 50) : state.reminderHistory,
        wellbeing:
          response === 'completed'
            ? { ...state.wellbeing, remindersAcknowledged: state.wellbeing.remindersAcknowledged + 1 }
            : state.wellbeing,
      }
    }),

  updateWellbeingPrefs: (patch) => set((state) => ({ ...state, ...patch })),

  updateHealth: (patch) => set((state) => ({ ...state, ...patch })),

  addGuardian: (guardian) =>
    set((state) => {
      const newGuardian: Guardian = {
        ...guardian,
        id: `g-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      }
      const existing =
        guardian.role === 'primary'
          ? state.guardians.map((g) => ({ ...g, role: 'family' as const }))
          : state.guardians
      return { guardians: [...existing, newGuardian] }
    }),

  toggleGuardianConnection: (id) =>
    set((state) => ({
      guardians: state.guardians.map((g) => (g.id === id ? { ...g, connected: !g.connected } : g)),
    })),

  setPrimaryGuardian: (id) =>
    set((state) => ({
      guardians: state.guardians.map((g) => ({
        ...g,
        role: g.id === id ? 'primary' : 'family',
      })),
    })),

  removeGuardian: (id) =>
    set((state) => ({
      guardians: state.guardians.filter((g) => g.id !== id),
    })),

  updateAIPrefs: (patch) => set((state) => ({ ...state, ...patch })),

  toggleSharingPermission: (key) =>
    set((state) => ({
      sharingPermissions: state.sharingPermissions.map((sp) =>
        sp.key === key ? { ...sp, allowed: !sp.allowed } : sp,
      ),
    })),

  revokeAllGuardianSharing: () =>
    set((state) => ({
      sharingPermissions: state.sharingPermissions.map((sp) => ({ ...sp, allowed: false })),
      guardians: state.guardians.map((g) =>
        g.role === 'primary' ? { ...g, connected: false } : g,
      ),
    })),

  addActivity: (name, duration) =>
    set((state) => ({
      activities: [
        ...state.activities,
        {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: name.trim(),
          duration: duration.trim() || '00:30',
          videoPlaceholder: true,
        },
      ],
    })),

  moveActivity: (id, direction) =>
    set((state) => {
      const idx = state.activities.findIndex((a) => a.id === id)
      if (idx === -1) return state
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1
      if (targetIdx < 0 || targetIdx >= state.activities.length) return state
      const next = [...state.activities]
      const [moved] = next.splice(idx, 1)
      next.splice(targetIdx, 0, moved)
      return { activities: next }
    }),

  removeActivity: (id) =>
    set((state) => ({
      activities: state.activities.filter((a) => a.id !== id),
    })),

  updateNotifications: (patch) =>
    set((state) => ({
      notifications: { ...state.notifications, ...patch },
    })),

  updateAppPermissions: (patch) =>
    set((state) => ({
      appPermissions: { ...state.appPermissions, ...patch },
    })),

  resetProfile: () => set({ ...initialDemoData, section: 'main' }),
}))
