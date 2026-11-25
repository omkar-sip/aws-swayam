# Architecture decisions

## ADR-001 — Deterministic client shell first

- Date: 2026-11-25 IST
- Status: Accepted
- Decision: Build the React/Vite/TypeScript/Zustand UI shell and deterministic mock interactions before provider integrations.
- Rationale: Confirmation, consent, accessibility, and cancellation are product safety boundaries; a UI contract can be reviewed without introducing keys or personal health data.
- Consequences: Camera analysis, voice, Firebase, and WhatsApp are intentionally simulated or deferred. The store contains only transient UI/preferences state.
- Source: `SWAYAM_PRODUCT_REQUIREMENTS.md`, SW-001/SW-002/SW-101–SW-106.

## ADR-002 — Exactly three primary destinations

- Date: 2026-11-25 IST
- Status: Accepted
- Decision: Keep Home, Camera, and Profile as the only primary navigation destinations. Guardian controls belong inside Profile.
- Rationale: The PRD prioritizes low cognitive load and explicitly forbids a fourth bottom tab.
- Consequences: Features are grouped inside Profile. As requested by the user on 2026-11-25, selecting Camera opens a dedicated camera view and immediately requests browser camera access (ADR-009).

## ADR-009 — Camera navigation opens the live view

- Date: 2026-11-25 IST
- Status: Accepted, explicit user correction of the previous dashboard flow.
- Decision: Selecting Camera opens a full-screen capture surface and requests the rear camera immediately. Browser permission remains required. Header, demo cards, and bottom navigation are replaced by camera controls until Close is selected.
- Consequences: Prescription, Lab Report, and Label modes use Zustand. Capture and Gallery produce a local review with Retake and Save photo. No image is uploaded and no synthetic result is presented as analysis. Streams are stopped on capture, upload, close, camera switch, backgrounding, and late permission resolution after exit. Real analysis remains a separate integration task.

## ADR-003 — Demo Firebase project for local authorization tests

- Date: 2026-11-25 IST
- Status: Accepted
- Decision: Point local Firebase tooling at the reserved `demo-swayam` project ID and keep rules tests emulator-only until a real project is approved.
- Rationale: Firebase demo projects prevent accidental production access while allowing Firestore Rules evaluation. Local tests must prove owner, guardian scope, and revocation boundaries without personal data.
- Consequences: `SW-003` verifies the authorization skeleton only. Auth providers, App Check, retention, deletion, server authorization, and deployment remain Phase 2 work and require a named reviewer.

## ADR-004 — Guarded Firebase client initialization

- Date: 2026-11-25 IST
- Status: Accepted
- Decision: The browser client reads only `VITE_FIREBASE_*` values and returns no Firebase services while required values are absent or placeholders. App Check readiness is tracked separately from basic Firebase configuration.
- Rationale: The repository must boot and test without a real project, while preventing accidental initialization against an unapproved environment.
- Consequences: `.env.example` is safe to commit, `.env.local` is ignored, and SW-201 remains incomplete until an approved project and App Check site key are supplied.

## ADR-008 — Opt-in web App Check

- Date: 2026-11-25 IST
- Status: Accepted
- Decision: Initialize Firebase App Check with reCAPTCHA Enterprise only when `VITE_FIREBASE_APPCHECK_ENABLED=true`, a non-placeholder site key exists, and emulators are disabled.
- Rationale: App Check must protect real project traffic without breaking emulator workflows or silently relying on an unregistered site key.
- Consequences: The preview remains unchanged until the Firebase App Check web app is registered and the environment is rebuilt with the approved site key. A debug token may be supplied locally only through ignored environment files.

## ADR-005 — Provider identity does not grant care role

- Date: 2026-11-25 IST
- Status: Accepted
- Decision: Google, email/password, and phone authentication establish identity only. Senior/guardian/support access comes from trusted Firebase custom claims plus consent rules.
- Rationale: A signed-in user must not be able to self-declare as a senior, guardian, or support operator from client code.
- Consequences: Newly authenticated users can appear as `unassigned` until an approved backend/onboarding workflow assigns a role. Protected data remains inaccessible while unassigned.

## ADR-006 — Pending role request before trusted provisioning

- Date: 2026-11-25 IST
- Status: Accepted
- Decision: An authenticated user selects a requested use (`senior` or `guardian`) in onboarding. The client creates a `pending` role request; it never writes an approved role or custom claim. Guardian requests require an invitation reference.
- Rationale: “Role pending” must have a clear next action without allowing self-escalation. A senior invitation and trusted server review are required before guardian access can exist.
- Consequences: Unassigned users can use the setup flow but cannot access protected data. The next phase must add trusted approval, invitation verification, and the consent ledger.

## ADR-007 — Trusted callable provisioning for roles and invitations

- Date: 2026-11-25 IST
- Status: Accepted
- Decision: Role claims, guardian invitation issuance, token verification, and guardian grant creation run in Functions v2 using Admin SDK. The browser only requests these operations.
- Rationale: Firebase custom claims and cross-user grants must never be client-writable. Invitation tokens are stored as hashes and expire after seven days.
- Consequences: The flow is safe to review locally, but it is not production-ready until Functions are deployed/configured and tested with non-production accounts, including expiry, replay, revocation, and App Check.
