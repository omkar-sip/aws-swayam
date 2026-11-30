# Session handoff — 2026-11-25 15:30 IST

## Camera correction — 2026-11-25 IST (SW-107)

- 19:55 IST follow-up: final names are Prescription and Label Analyzer in the mode buttons, headings, preview descriptions and accessible labels. Updated browser expectations and demo documentation. Build/typecheck, 12 unit tests and browser camera checks passed; mobile screenshot inspected. Deployed `index-YmNwxr7w.js` to the existing testing URL.

- 19:53 IST follow-up: renamed the visible PD mode to Prescription Decoder and adjusted the selector grid to wrap full labels on narrow screens. Build/typecheck, 12 unit tests, and browser camera regression passed; mobile screenshot inspected. Deployed to the same testing URL with `index-BESZwkd8.js` and `index-BncmWkGB.css`.

- Camera navigation now mounts a dedicated full-screen camera and requests the rear camera immediately. It no longer renders a dashboard, guided panel, bottom navigation, or stale sample result.
- Added capture at camera resolution, local photo review/download, retake, gallery upload, camera flip, mode selection in Zustand, browser-permission errors and native-camera fallback.
- Removed the old CameraView and its unreachable duplicate JSX. Streams and object URLs are released on replacement/exit, including late permission resolution; camera stops while the page is hidden.
- Verification: `npm run build` passed (includes TypeScript); `npm run test` passed 12/12; `node scripts/check-camera.mjs` passed with an isolated Edge profile and synthetic camera frames. Checked all modes, capture, retake, flip, gallery, denied permission, delayed permission after close, track cleanup, no browser runtime exceptions, and layouts at 360×780, 390×844, 844×390 and 1280×800.
- Browser evidence: `%TEMP%/swayam-camera-preview.png`; no real photos used. Existing Firebase/Storage rules are unchanged, so emulator rules tests were not rerun for this UI change.
- Deployed the camera correction to https://swayam-sahayak--testing-o1lfuup7.web.app at 19:45 IST. Hosting version `0428af47f28180e9`; HTTP 200 and the deployed `index-OyhHc4aK.js` asset reference verified. Preview expires 2026-12-02 at 19:45 IST.
- Limitation / next task: SW-501 live image analysis remains unconnected; captured/uploaded photos stay local. Verify physical phone camera permissions on the testing URL.

- Base commit / branch: No git repository initialized in the supplied workspace.
- Current phase and gate: Phase 2 / G2 preparation, trusted role and consent-invitation flow deployed and ready for emulator/live smoke review.
- Last completed task IDs: SW-001, SW-002, SW-003, SW-101, SW-102, SW-103, SW-104, SW-105, SW-106, SW-201, SW-202, SW-203. SW-203 is ready for review.
- Files changed: Repo docs, Vite/React scaffold, Zustand UI store, locale dictionaries, responsive UI, PWA metadata, Firebase emulator config/rules, Functions v2 health boundary, emulator tests, guarded client configuration, emulator endpoint wiring, provider-connected auth surface, Zustand auth store, role-request service, role-request UI, trusted role/invite callables, Zustand consent store, and consent UI.
- Tests run + pass/fail: `npm run typecheck`, `npm run test`, `npm run build`, `npm run typecheck --prefix functions`, `npm run build --prefix functions` — passed. Unit tests: 11/11 passed. Firestore rules: 6/6 passed, including custom-role claims and pending role requests. Live `health` endpoint returned HTTP 200 with `status: ok`.
- What is currently running / deployed: Frontend redeployed to Firebase Hosting preview channel `testing`: https://swayam-sahayak--testing-o1lfuup7.web.app (expires 2026-12-02 IST). Firebase Functions v2 `health`, `requestRole`, and `createGuardianInvite` are active in `asia-south1` on project `swayam-sahayak` after Blaze billing was enabled. Web App Check initialization is implemented but remains opt-in until its site key is registered and enabled.
- Open blockers and secrets needed (names ONLY, never values): Real Firebase project ID/config, Auth providers, App Check registration, Meta test credentials, named safety reviewer, retention/deletion policy.
- Decisions made and ADR links: ADR-001, ADR-002, and ADR-003 in `docs/DECISIONS.md`.
- Known defects and safety concerns: Role provisioning and invitation redemption are deployed but still need authenticated live smoke tests, including invitation expiry, replay, revocation, and App Check. Voice, camera, OCR, medical interpretation, and messaging remain incomplete. `npm audit` reports transitive Firebase CLI development-tool findings; production dependencies remain separate.
- Exact next task ID and first safe command/action: Perform the SW-203 authenticated live smoke test from the testing URL: sign in, request the senior role, verify the claim, create a scoped guardian invite, and redeem it with a second test account. Do not use real health data.
- Do not touch: Real health data, live API keys, prescription logic, guardian visibility, or checkout flows.

## Stage update — Phase 2 hardening

- Audit events and senior-controlled pending-invite revocation are implemented and deployed.
- Active Functions: `health`, `requestRole`, `createGuardianInvite`, and `revokeGuardianInvite` in `asia-south1`.
- Testing URL: https://swayam-sahayak--testing-o1lfuup7.web.app (expires 2026-12-02 IST).
- Verification: 11/11 unit tests, 6/6 Firestore Rules tests, client/Functions typechecks and builds, deployed Functions list, and live health check passed.
- Remaining stage gates: 6 — finish Phase 2 G2 verification, then Phases 3, 4, 5, 6, and 7.
- Open items: authenticated smoke review, App Check registration/enforcement, retention/deletion hooks, named safety review, and artifact cleanup policy decision.

## Phase 2 completion audit - 2026-11-25 17:20 IST

- Phase 2 implementation status: complete and deployed to the testing project; G2 approval remains gated by five owner actions in `docs/PHASE2_EXIT_CHECKLIST.md`.
- Frontend: finalized Firebase Hosting testing release at https://swayam-sahayak--testing-o1lfuup7.web.app. The channel responds with HTTP 200 and expires 2026-12-02 IST.
- Backend: `health`, `requestRole`, `createGuardianInvite`, `revokeGuardianInvite`, and scheduled `retentionSweep` are ACTIVE in `asia-south1`.
- Verification: 11/11 unit tests, 7/7 Firestore Rules tests, 4/4 Storage Rules tests, client and Functions typechecks/builds, live health endpoint HTTP 200, deployed Functions list, and finalized Hosting channel.
- Security boundary: Storage and Firestore rules require approved role claims plus consent scope; revoked scopes are denied; callable App Check enforcement is configurable but remains off until the project owner registers the approved Hosting domain and site key.
- Deployment note: Firebase reported no Artifact Registry cleanup policy. This was intentionally left as an owner decision because enabling automatic deletion changes persistent project retention behavior.
- Remaining stage gates: 6 - close the Phase 2 G2 owner gate, then Phases 3, 4, 5, 6, and 7.

## Hackathon acceleration update - 2026-11-25 17:55 IST

- Added a Zustand-backed guided demo mode for the four-hour presentation window. It runs without Firebase sign-in, real health data, or provider credentials.
- Demo path: voice check-in confirmation -> camera explanation -> purpose-specific guardian sharing -> safety promise.
- Demo URL: https://swayam-sahayak--testing-o1lfuup7.web.app/?demo=1
- Runbook: `docs/HACKATHON_DEMO.md`.
- The production security boundary remains intact; this is a synthetic presentation path, not a bypass for protected data.

## Multi-phase integration scaffold - 2026-11-25 18:08 IST

- Added backend-safe workflow boundaries for voice, confirmed check-ins, document analysis, reminder proposals/review, weekly guardian summaries, WhatsApp webhook intake, dedupe, delivery states, and scheduled dispatch.
- Added frontend callable wrappers in `src/lib/workflows.ts`; browser code receives no provider credentials.
- Added placeholder configuration in `.env.example` and `functions/.env.example` for Sarvam, Meta WhatsApp, Gemini, ElevenLabs and optional commerce partners.
- Deployed Functions: 13 active in `asia-south1`, including `voiceTurn`, `confirmCheckin`, `analyzeDocument`, `createReminderProposal`, `reviewReminder`, `createGuardianSummary`, `metaWebhook`, and `dispatchNotificationJobs`.
- Live health result: HTTP 200. Provider state is intentionally `sarvam: placeholder`, `meta: placeholder`, `reasoning: mock`, `commerce: disabled-until-partner-review`.
- Remaining stage gates: 6. Implementation scaffolds for Phases 3–5 exist; live provider credentials, benchmark corpus, Meta test-account smoke, safety/privacy review, controlled pilot evidence, and commerce approvals remain before claiming G3–G7 production readiness.

## G2 verification update - 2026-11-25 18:32 IST

- Automated G2 evidence: 7/7 Firestore Rules tests, 4/4 Storage Rules tests, 3/3 server consent authorization tests, 11/11 client tests, and live Functions health HTTP 200.
- Final G2 Functions revision deployed: 13 active Functions in `asia-south1`.
- Verified behavior: unauthorized guardians are denied check-ins, documents, transcripts and private document storage; revoked scopes are denied; server notification authorization fails closed for revoked/malformed grants.
- G2 is not formally approved yet because App Check registration/enforcement, authenticated live synthetic-account smoke, privacy/safety approval of retention values, and Artifact Registry cleanup approval require project-owner action.

## Profile Activities looping GIF & steps update - 2026-11-26 07:18 IST

- Converted the 4 uploaded `.mp4` exercise videos into infinitely looping (`loop=0`) `.gif` files in `public/activities/`: `seated-belly-breathing.gif`, `seated-overhead-arm-raises.gif`, `chair-supported-calf-raises.gif`, and `chair-sit-to-stand.gif` (and removed the temporary static `.webp` files).
- Updated `src/store/profileStore.ts`, `src/components/ProfilePage.tsx`, `src/components/profilePage.css`, and `src/store/profileStore.test.ts` with concise 3-step instructions per exercise and an exercise countdown timer modal (`Are you ready?` → `3`, `2`, `1` → `00:30` countdown with Pause/Resume, Restart, progress bar, and completion state) that starts when the user taps **Start** or selects an exercise.

## AWS Amplify Hosting preparation — 2026-11-30 IST

- Prepared the React/Vite app for AWS Amplify Hosting while preserving Firebase Auth, Firestore, Storage, and Cloud Functions (`asia-south1`).
- Added `amplify.yml` (`npm ci`, `npm run build`, output `dist`), `README.md`, `AWS_DEPLOYMENT.md`, `SUBMISSION_CHECKLIST.md`, and updated `.env.example`.
- Added SPA route resolution (`src/lib/routes.ts`, `src/lib/routes.test.ts`) wired in `src/App.tsx` so direct refreshes on `/guardian`, `/reminders`, `/telegram`, `/onboarding`, `/camera`, and `/profile` resolve cleanly once Amplify's SPA rewrite rule (`200 (Rewrite)` → `/index.html`) is applied.
- Added isolated private S3 upload preparation adapter (`src/lib/awsUploadService.js`, `src/lib/awsUploadService.test.js`) with mock fallback and zero frontend AWS credentials.
- Manual owner actions remaining: connect repo in AWS Amplify Hosting (`omkar-sip/aws-swayam`), add `VITE_FIREBASE_*` env vars, configure Amplify SPA rewrite rule, add `<branch>.<app-id>.amplifyapp.com` to Firebase Authentication → Settings → Authorized domains, and verify live sign-in/Firestore/routing from the Amplify URL.
