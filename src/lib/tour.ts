import { driver } from 'driver.js'
import 'driver.js/dist/driver.css'
import type { Locale } from './i18n'

type TourStepCopy = {
  title: string
  description: string
}

const TOUR_STORAGE_PREFIX = 'swayam_tour_seen_'

const tourCopy: Record<Locale, TourStepCopy[]> = {
  en: [
    { title: 'Talk to Swayam', description: 'Say "Hello" or tap the orb to speak naturally.' },
    { title: 'Type Anytime', description: 'Prefer typing? Ask questions or set reminders here.' },
    { title: 'Quick Actions', description: 'Open check-ins, prescription scan, reminders, or guardian sharing.' },
    { title: 'Smart Camera', description: 'Scan prescriptions, food labels, or lab reports with voice summaries.' },
    { title: 'Alerts & Language', description: 'Check active reminders on the bell or change language in the menu.' },
  ],
  hi: [
    { title: 'स्वयम् से बात करें', description: '"हैलो" बोलें या ऑर्ब पर टैप करके हिंदी में बात करें।' },
    { title: 'लिखकर पूछें', description: 'आप यहाँ टाइप करके भी सवाल पूछ या रिमाइंडर लगा सकते हैं।' },
    { title: 'त्वरित विकल्प', description: 'यहाँ से हेल्थ चेक-इन, पर्ची, रिमाइंडर या अभिभावक शेयरिंग खोलें।' },
    { title: 'स्मार्ट कैमरा', description: 'पर्ची, खाने का लेबल या लैब रिपोर्ट स्कैन करें और आवाज़ में सुनें।' },
    { title: 'अलर्ट और भाषा', description: 'घंटी से रिमाइंडर देखें और मेन्यू से अपनी भाषा बदलें।' },
  ],
  mr: [
    { title: 'स्वयमशी बोला', description: '"हॅलो" बोला किंवा ऑर्बवर टॅप करून मराठीत बोला.' },
    { title: 'येथे टाइप करा', description: 'तुम्ही येथे टाइप करूनही प्रश्न विचारू किंवा स्मरणपत्र लावू शकता.' },
    { title: 'जलद पर्याय', description: 'चेक-इन, प्रिस्क्रिप्शन, स्मरणपत्र किंवा पालक शेअरिंग उघडा.' },
    { title: 'स्मार्ट कॅमेरा', description: 'प्रिस्क्रिप्शन, अन्न लेबल किंवा लॅब रिपोर्ट स्कॅन करा आणि ऐका.' },
    { title: 'अलर्ट आणि भाषा', description: 'बेलवर सक्रिय स्मरणपत्रे पहा आणि मेनूमधून भाषा बदला.' },
  ],
  kn: [
    { title: 'ಸ್ವಯಂ ಜೊತೆ ಮಾತನಾಡಿ', description: '"ಹಲೋ" ಎನ್ನಿ ಅಥವಾ ಆರ್ಬ್ ಒತ್ತಿ ಕನ್ನಡದಲ್ಲಿ ಮಾತನಾಡಿ.' },
    { title: 'ಟೈಪ್ ಮಾಡಿ', description: 'ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ ಪ್ರಶ್ನೆ ಕೇಳಬಹುದು ಅಥವಾ ಜ್ಞಾಪನೆ ಸೇರಿಸಬಹುದು.' },
    { title: 'ತ್ವರಿತ ಆಯ್ಕೆಗಳು', description: 'ಚೆಕ್-ಇನ್, ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್, ಜ್ಞಾಪನೆ ಅಥವಾ ಗಾರ್ಡಿಯನ್ ಹಂಚಿಕೆ ತೆರೆಯಿರಿ.' },
    { title: 'ಸ್ಮಾರ್ಟ್ ಕ್ಯಾಮೆರಾ', description: 'ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್, ಆಹಾರ ಲೇಬಲ್ ಅಥವಾ ಲ್ಯಾಬ್ ವರದಿ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ.' },
    { title: 'ಎಚ್ಚರಿಕೆ ಮತ್ತು ಭಾಷೆ', description: 'ಬೆಲ್‌ನಲ್ಲಿ ಜ್ಞಾಪನೆ ನೋಡಿ ಮತ್ತು ಮೆನುವಿನಲ್ಲಿ ಭಾಷೆ ಬದಲಿಸಿ.' },
  ],
}

export function hasSeenTour(userId: string, storage?: Pick<Storage, 'getItem'>): boolean {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
  if (!store || !userId) return false
  try {
    return store.getItem(`${TOUR_STORAGE_PREFIX}${userId}`) === '1'
  } catch {
    return false
  }
}

export function markTourSeen(userId: string, storage?: Pick<Storage, 'setItem'>): void {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined)
  if (!store || !userId) return
  try {
    store.setItem(`${TOUR_STORAGE_PREFIX}${userId}`, '1')
  } catch {
    // Ignore storage quota/private mode errors.
  }
}

export function shouldAutoStartTour(
  userId: string,
  signedInFromAuthScreen: boolean,
  storage?: Pick<Storage, 'getItem'>,
): boolean {
  if (!userId) return false
  return signedInFromAuthScreen || !hasSeenTour(userId, storage)
}

export function startSwayamTour(locale: Locale, options?: { onDone?: () => void }) {
  if (typeof document === 'undefined') return
  const copy = tourCopy[locale] ?? tourCopy.en
  const steps = [
    { element: '.orb-stage-card', popover: { title: copy[0].title, description: copy[0].description, side: 'bottom' as const, align: 'center' as const } },
    { element: '.typed-inline', popover: { title: copy[1].title, description: copy[1].description, side: 'top' as const, align: 'center' as const } },
    { element: '.action-grid', popover: { title: copy[2].title, description: copy[2].description, side: 'top' as const, align: 'center' as const } },
    { element: '.nav-button.prominent', popover: { title: copy[3].title, description: copy[3].description, side: 'top' as const, align: 'center' as const } },
    { element: '.topbar-actions', popover: { title: copy[4].title, description: copy[4].description, side: 'bottom' as const, align: 'end' as const } },
  ].filter((step) => document.querySelector(step.element) !== null)

  if (steps.length === 0) return

  const tour = driver({
    showProgress: true,
    animate: true,
    overlayOpacity: 0.58,
    stagePadding: 6,
    stageRadius: 14,
    steps,
    onDestroyed: () => {
      options?.onDone?.()
    },
  })
  tour.drive()
  return tour
}
