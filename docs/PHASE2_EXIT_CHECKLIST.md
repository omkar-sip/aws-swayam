# Phase 2 exit checklist

Phase 2 is the identity, authorization, consent, audit, and retention gate. It must be closed before voice, messaging, or real health data work begins.

## Implemented in the workspace

- Firebase client configuration is guarded by placeholders and emulator wiring.
- Google, email/password, phone verification, email verification, and password recovery are wired.
- Unassigned users cannot self-assign a role; trusted Functions set custom claims.
- Guardian invitations are hashed, scoped, seven-day, one-time, idempotent, auditable, and revocable before redemption.
- Firestore and Storage rules deny by default and check role plus consent scope.
- Retention sweep deletes expired invitations, stale pending role requests, and old audit metadata using prototype-only policy values.
- Zustand owns browser session, role-request, and consent UI state; server remains authoritative.

## Evidence

- Client unit tests: 11/11 passed.
- Firestore Rules emulator tests: 7/7 passed.
- Storage Rules emulator tests: 4/4 passed.
- Server consent authorization tests: 3/3 passed, including revoked-scope send denial.
- Client typecheck/build passed.
- Functions typecheck/build passed.
- 13 deployed Functions are active in `asia-south1`; live health endpoint returns HTTP 200.

## Required project-owner actions before G2 is closed

1. Register the approved Hosting domain in Firebase App Check with reCAPTCHA Enterprise and place the site key in ignored environment files.
2. Set `VITE_FIREBASE_APPCHECK_ENABLED=true` and `SWAYAM_ENFORCE_APPCHECK=true`, rebuild, redeploy, and verify a valid App Check token reaches callable Functions.
3. Run the authenticated smoke flow with synthetic accounts: senior role request, scoped invite, duplicate request retry, invite revoke, invite expiry/replay, guardian redemption, and revoked-scope reads.
4. Obtain privacy/safety approval for the prototype retention values before any real records are collected.
5. Decide and explicitly approve the Firebase Artifact Registry cleanup retention policy.

Automated G2 evidence is complete. Until these five project-owner actions are complete, this repository remains Phase 2 implementation-complete but not G2-approved for production or real health data.
