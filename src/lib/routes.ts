import type { Destination } from '../store/appStore'
import type { ProfileSection } from '../store/profileStore'

export type ResolvedRoute = {
  destination: Destination
  profileSection: ProfileSection
  canonicalPath: string
}

/**
 * Resolves an incoming SPA pathname to a Swayam destination and profile section.
 * Keeps the three-tab navigation model intact while supporting direct loads and
 * browser refreshes on deep paths hosted on AWS Amplify.
 */
export function resolveRoute(pathname: string): ResolvedRoute {
  const normalized = pathname.trim().toLowerCase().replace(/\/+$/, '') || '/'

  switch (normalized) {
    case '/camera':
      return { destination: 'camera', profileSection: 'main', canonicalPath: '/camera' }
    case '/profile':
      return { destination: 'profile', profileSection: 'main', canonicalPath: '/profile' }
    case '/guardian':
    case '/guardians':
      return { destination: 'profile', profileSection: 'guardians', canonicalPath: '/guardian' }
    case '/telegram':
      return { destination: 'profile', profileSection: 'guardians', canonicalPath: '/telegram' }
    case '/reminders':
      return { destination: 'profile', profileSection: 'reminders', canonicalPath: '/reminders' }
    case '/onboarding':
      return { destination: 'home', profileSection: 'main', canonicalPath: '/onboarding' }
    case '/':
    case '/home':
    default:
      return { destination: 'home', profileSection: 'main', canonicalPath: '/' }
  }
}

export function pathForAppState(
  destination: Destination,
  profileSection: ProfileSection,
  currentPathname = '/',
): string {
  const current = currentPathname.trim().toLowerCase().replace(/\/+$/, '') || '/'

  if (destination === 'camera') return '/camera'
  if (destination === 'profile') {
    if (profileSection === 'guardians') {
      return current === '/telegram' ? '/telegram' : '/guardian'
    }
    if (profileSection === 'reminders') return '/reminders'
    return '/profile'
  }
  return current === '/onboarding' ? '/onboarding' : '/'
}

