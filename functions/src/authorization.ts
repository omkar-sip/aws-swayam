export function hasActiveConsentScope(grantValue: unknown, scope: string): boolean {
  if (!grantValue || typeof grantValue !== 'object') return false
  const grant = grantValue as { status?: unknown; scopes?: unknown }
  if (grant.status !== 'approved' || !grant.scopes || typeof grant.scopes !== 'object') return false
  return (grant.scopes as Record<string, unknown>)[scope] === true
}
