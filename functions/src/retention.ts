/**
 * Prototype retention policy for synthetic/test data only.
 * These values require privacy and legal review before production use.
 */
export const retentionPolicy = {
  expiredInviteGraceDays: 30,
  pendingRoleRequestDays: 30,
  auditEventDays: 365,
  batchLimit: 100,
} as const

export function cutoffMillis(now: number, days: number): number {
  return now - days * 24 * 60 * 60 * 1000
}
