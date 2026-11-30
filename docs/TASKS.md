# Swayam task board

Statuses: `TODO` → `IN_PROGRESS` → `BLOCKED` / `REVIEW` → `DONE`.

| ID | Status | Owner | Depends on | Files touched | Verification | Evidence |
|---|---|---|---|---|---|---|
| SW-001 | DONE | Codex | None | `AGENTS.md`, `docs/*` | Repo protocol and phase plan recorded | This commit/workspace |
| SW-002 | DONE | Codex | SW-001 | `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/*`, `public/*` | `npm run typecheck`, `npm run test`, `npm run build` | Local command output in handoff |
| SW-003 | DONE | Codex | SW-002 | `firebase.json`, `.firebaserc`, `firestore.rules`, `storage.rules`, `functions/*`, `tests/*` | `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:rules`, `npm run typecheck --prefix functions` | 4/4 Firestore emulator tests passed; demo project only |
| SW-201 | REVIEW | Codex | SW-003 | `.env.example`, `functions/.env.example`, `src/lib/firebaseClient.ts`, `src/lib/firebaseClient.test.ts`, `package.json` | `npm run typecheck`, `npm run test`, `npm run build`, deployed Functions list, live health check | Firebase config, emulator wiring, opt-in client App Check, callable enforcement switch, and 5 active Functions verified; App Check project registration remains |
| SW-202 | REVIEW | Codex | SW-201 | `src/lib/auth.ts`, `src/store/authStore.ts`, `src/components/AuthPanel.tsx`, `src/App.tsx`, `src/styles.css`, `src/lib/auth.test.ts` | `npm run typecheck`, `npm run test`, `npm run build` | 11/11 unit tests; Google, email/password, phone, email verification, password recovery, and role-pending onboarding use Zustand |
| SW-203 | REVIEW | Codex | SW-202 | `src/lib/roleRequests.ts`, `src/store/consentStore.ts`, `src/components/ConsentPanel.tsx`, `functions/src/index.ts`, `firestore.rules`, `tests/firestore.rules.test.ts` | App + Functions typecheck/build, `npm run test`, `npm run test:rules`, deployed health check | Scoped, hashed, one-time, idempotent guardian invitations; 7/7 Firestore Rules tests; live health endpoint 200; authenticated callable flow remains for owner smoke review |
| SW-204 | REVIEW | Codex | SW-203 | `firestore.rules`, `storage.rules`, `tests/firestore.rules.test.ts`, `tests/storage.rules.test.ts`, `package.json` | `npm run test:rules`, `npm run test:storage-rules` | Deny-by-default Firestore and Storage rules; 7/7 Firestore and 4/4 Storage emulator tests passed, including revoked-scope denial |
| SW-205 | REVIEW | Codex | SW-204 | `functions/src/index.ts`, `functions/src/retention.ts`, `src/lib/roleRequests.ts`, `src/store/consentStore.ts`, `src/components/ConsentPanel.tsx`, `src/lib/i18n.ts` | App + Functions typecheck/build, `npm run test`, `npm run test:rules`, deployed Functions list | Structured audit events, request idempotency, senior-controlled revocation, schema versions, and scheduled `retentionSweep` deployed; policy approval and authenticated smoke review remain |
| SW-301 | REVIEW | Codex | SW-205 | `functions/src/integrations.ts`, `functions/src/index.ts`, `functions/.env.example` | Functions typecheck/build; deterministic mock contract | Provider-neutral voice turn, intent classification, short-lived confirmation token, server-confirmed check-in, and mock fallback implemented |
| SW-302 | TODO | Codex | SW-301 | `functions/src/integrations.ts` | Provider benchmark and synthetic multilingual corpus | Sarvam placeholders are ready; live STT/TTS is intentionally disabled until key and benchmark are supplied |
| SW-303 | REVIEW | Codex | SW-301 | `functions/src/integrations.ts`, `functions/src/index.ts` | Functions typecheck/build | Deterministic intent/confirmation/cancel boundary and idempotent server actions implemented |
| SW-304 | REVIEW | Codex | SW-303 | `functions/src/index.ts` | Functions typecheck/build | Confirmed self-reported check-in writes to senior-owned data without persisting raw transcript by default |
| SW-401 | REVIEW | Codex | SW-205 | `functions/src/integrations.ts`, `functions/src/index.ts`, `functions/.env.example` | Functions typecheck/build; webhook contract review | Meta challenge/signature boundary, normalized inbound events, provider-ID dedupe, delivery state machine and dispatch scheduler implemented |
| SW-403 | REVIEW | Codex | SW-401 | `functions/src/index.ts` | Functions typecheck/build | Reminder proposals, senior review, timezone field and bounded notification job queue implemented |
| SW-406 | REVIEW | Codex | SW-203 | `functions/src/index.ts` | Functions typecheck/build | Consent-rechecked minimal weekly guardian summary and optional WhatsApp queue implemented |
| SW-501 | REVIEW | Codex | SW-205 | `functions/src/index.ts`, `functions/src/integrations.ts` | Functions typecheck/build | Synthetic document analysis contract includes mode, provenance, uncertainty and safety text |
| SW-101 | DONE | Codex | SW-001 | `src/App.tsx`, `src/styles.css`, `src/store/*` | Responsive shell, keyboard mode selector, mock playback | Local build + unit tests |
| SW-102 | DONE | Codex | SW-101 | `src/App.tsx`, `src/styles.css` | Home hero and single primary voice CTA | Local build |
| SW-103 | DONE | Codex | SW-101 | `src/App.tsx`, `src/styles.css` | Three camera modes, tap and keyboard alternatives | Local build |
| SW-104 | DONE | Codex | SW-101 | `src/App.tsx`, `src/styles.css` | Profile list with future commerce disclosure | Local build |
| SW-105 | DONE | Codex | SW-101 | `src/store/appStore.ts` | UI state only; no auth or consent truth | Unit tests |
| SW-106 | DONE | Codex | SW-101 | `src/lib/i18n.ts`, `src/App.tsx` | EN/HI/MR/KN dictionaries and language switcher | Typecheck + unit tests |
| SW-107 | DONE | Codex | SW-103 | `src/components/CameraView.tsx`, `src/components/camera.css`, `src/App.tsx`, `src/store/appStore*`, `scripts/check-camera.mjs` | Production build/typecheck, 12 unit tests, synthetic-device browser regression | Camera icon opens full-screen live view; capture/gallery/retake/flip work; stale results removed; denial, late permission resolution, and responsive layouts pass |

## Phase gates

SW-107 label follow-up (2026-11-25): final requested names are Prescription, Lab Report, and Label Analyzer; mode buttons fit mobile and landscape widths. Build/typecheck, 12 unit tests and the existing browser camera regression passed; deployed to the testing channel.lL

- **G0:** project boots; docs and risk log exist; no live personal health data.
- **G1:** the three destinations work at mobile and desktop sizes, and mock camera results support readable playback.
- **G2:** Firebase rules and consent ledger deny unauthorized access before any pilot data.
- **G3:** real voice/check-in vertical slice passes confirmation and language test corpus.

The Phase 2 implementation is complete and deployed to the testing project. G2 approval is still pending the five project-owner actions in `docs/PHASE2_EXIT_CHECKLIST.md`; the workspace must not advance to G3 until those actions pass.

Profile Activities follow-up (2026-11-26): converted the 4 exercise `.mp4` videos to looping `.gif` files in `public/activities/`, shortened step copy, and added an `Are you ready?` → `3, 2, 1` → `00:30` exercise countdown timer started from each activity card.

AWS Amplify Hosting preparation (2026-11-30): added `amplify.yml`, `README.md`, `AWS_DEPLOYMENT.md`, `SUBMISSION_CHECKLIST.md`, updated `.env.example`, added SPA route mapping (`src/lib/routes.ts`) for `/guardian`, `/reminders`, `/telegram`, `/onboarding`, and added isolated S3 upload preparation adapter (`src/lib/awsUploadService.js`). Pending owner console deployment and Firebase Authorized Domains update.