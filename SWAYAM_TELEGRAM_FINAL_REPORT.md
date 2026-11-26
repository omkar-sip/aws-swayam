# SWAYAM — Telegram, Reminders, Reports & Emergency SOS Final Report

**Project:** Swayam — Your Caring Voice Companion  
**Target Live URL:** https://swayam-sahayak.web.app/  
**Report Date:** 2026-11-26 IST

---

## 1. Existing Architecture (Before Phases 1–5)

- **Frontend:** React + Vite + TypeScript + Zustand (`src/App.tsx`, `src/components/ProfilePage.tsx`, `src/components/AuthPanel.tsx`, `src/components/ConsentPanel.tsx`, `src/components/CameraView.tsx`). Three-tab bottom navigation (`Home`, `Camera`, `Profile`).
- **Backend:** Firebase Cloud Functions v2 (`asia-south1`, `functions/src/index.ts`), Firestore (`firestore.rules`), Storage (`storage.rules`).
- **Prior Integrations:** Sarvam STT/TTS, Gemini orchestration/vision, Meta WhatsApp webhook scaffold (`metaWebhook`), and consent-scoped `guardianGrants` (`checkins`, `reminders`, `documents`, `transcripts`).
- **Gaps Found During Audit:** No Telegram webhook or guardian linking; no 3-attempt reminder escalation engine; client-only reminder list with `window.setTimeout` snooze; empty `firestore.indexes.json`; no Emergency SOS workflow; no guardian daily/weekly report scheduler.

---

## 2. Final Architecture

- **Authoritative Server Truth:** All reminder schedules, occurrence attempts, snooze windows, Telegram links, YES/NO actions, daily/weekly report preferences, delivery locks, and Emergency SOS events are stored in Cloud Firestore and mutated only via Cloud Functions v2 (Admin SDK).
- **Strict YES/NO-Only Telegram Bot:** `@AurapositiveBot` accepts `/start <token>` exclusively for initial guardian account linking. All actionable notifications use exactly two inline buttons (`✅ YES`, `❌ NO`). Free-text messages receive a static notice with zero AI/LLM involvement.
- **Resilient Web App:** Swayam web UI continues functioning when Telegram is unavailable; browser `setTimeout` snoozing was replaced by persistent `snoozeUntilMillis` state and backend evaluation.

---

## 3. Implemented Features

- **Phase 1:** Secure Telegram webhook (`telegramWebhook`), Firebase Secret Manager params (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`), single-use deep-link guardian account linking (`createTelegramLinkToken`, `getTelegramStatus`, `disconnectTelegram`, `sendTelegramTestNotification`), and reusable YES/NO inline keyboard infrastructure (`functions/src/telegram.ts`, `src/components/TelegramGuardianCard.tsx`).
- **Phase 2:** Persistent timezone-aware reminder engine (`functions/src/reminders.ts`), 6 reminder categories, elderly UI actions (`✅ Completed`, `❌ Not Completed`, `⏰ Remind Later`), 3-attempt escalation scheduler (`processReminderSchedules`), and medication dosage confirmation safety.
- **Phase 3:** Guardian Reminder Management Dashboard (`src/components/GuardianReminderDashboard.tsx`, `functions/src/guardianReminders.ts`) supporting Create, Edit, Delete, Upcoming Reminders, Reminder History, multiple elderly users, and optional Telegram YES/NO confirmation.
- **Phase 4:** Daily Snapshot & 7-Day Weekly Guardian Reports (`functions/src/guardianReports.ts`, `src/components/GuardianReportsPanel.tsx`) with automatic scheduled Telegram delivery (`dispatchGuardianReports`) and on-demand dashboard viewing.
- **Phase 5:** Emergency SOS workflow (`functions/src/emergencySos.ts`, `src/lib/emergencySos.ts`, `SosCard` in `src/App.tsx`, SOS alerts panel in `GuardianReminderDashboard.tsx`), Firestore composite indexes (`firestore.indexes.json`), and hardened security rules (`firestore.rules`).

---

## 4. Six Reminder Categories

Implemented in `REMINDER_CATEGORIES` (`functions/src/reminders.ts` & `src/lib/reminders.ts`) with category-specific retry/snooze policies (`CATEGORY_POLICIES`):
1. **Hydration** (`hydration`) — 15 min retry, 15 min snooze
2. **Meals** (`meals`) — 20 min retry, 20 min snooze
3. **Medication** (`medication`) — 15 min retry, 10 min snooze, `escalateOnNotCompleted: true`, requires `dosageConfirmed: true` and blocks AI-generated dosage changes
4. **Activity** (`activity`) — 30 min retry, 30 min snooze
5. **Appointments and Events** (`appointments`) — 15 min retry, 15 min snooze, `escalateOnNotCompleted: true`
6. **Sleep** (`sleep`) — 20 min retry, 15 min snooze

---

## 5. Three-Attempt Escalation

Implemented in `evaluateOccurrenceTick` (`functions/src/reminders.ts`) and `processReminderSchedules` (`functions/src/index.ts`):
1. Dispatches Attempt 1 at `scheduledForMillis`, waits configured category interval.
2. Dispatches Attempt 2 if unanswered, waits configured interval.
3. Dispatches Attempt 3 if unanswered, waits final response window.
4. After 3 unanswered attempts + final window, marks occurrence `userResponse: 'unanswered'`, `escalationStatus: 'alerted'`, and sends `SWAYAM REMINDER ALERT` to linked, consented guardians (`scopes.reminders === true`).
- Three unanswered attempts **never** automatically create an Emergency SOS event.

---

## 6. Guardian YES/NO Behavior

- **Reminder Escalation (`reminder_escalation`):**
  - `✅ YES`: Schedules one additional reminder attempt (`attempts: 4`), records `guardianResponse: 'yes'`, never marks the reminder completed.
  - `❌ NO`: Records `guardianResponse: 'no'`, keeps `userResponse: 'unanswered'`, schedules no extra reminder.
- **Guardian Reminder Approval (`guardian_reminder_confirm`):**
  - `✅ YES`: Activates pending create, applies pending edit, or executes pending delete.
  - `❌ NO`: Rejects pending create or discards pending edit/delete, leaving the existing reminder intact.
- **Emergency SOS (`emergency_sos`):**
  - `✅ YES`: Records guardian responding + timestamp (`acknowledged_responding`), **never** marks the elder safe or resolves the emergency.
  - `❌ NO`: Records guardian cannot respond, keeps emergency `active`, and queues backup-guardian escalation.

---

## 7. Guardian Reminder Management

Implemented in `listGuardianSeniorsAndReminders`, `guardianCreateReminder`, `guardianEditReminder`, `guardianDeleteReminder`, `sendGuardianUpcomingSummaryToTelegram`, and `GuardianReminderDashboard.tsx`:
- Supports multiple authorized elderly users via `guardianGrants`.
- Preserves historical completed occurrences on edits and deletions; cancels only future unattempted occurrences (`attempts === 0`).
- Read-only upcoming summary sends a clean list + dashboard link with zero extra buttons.

---

## 8. Daily Reports

Implemented in `buildDailySnapshotReport` (`functions/src/guardianReports.ts`):
- Derived strictly from Firestore `reminderOccurrences` and `checkins` within the guardian's configured IANA timezone window (`getZonedDayWindow`).
- Tracks `totalScheduled`, `completed`, `notCompleted`, `unanswered`, `pending`, `acknowledgedAlerts`, `checkinStatus`, and `reportedWellbeing` (`Good`, `Okay`, `Not Feeling Well`, `Needs Assistance`, `No Check-in`).
- Guardian alert acknowledgments never count as elderly-user completions; well-being is never inferred from reminder completion alone.
- Automatic delivery via `dispatchGuardianReports` with `guardianReportDeliveries` transactional duplicate prevention.

---

## 9. Weekly Reports

Implemented in `buildWeeklyGuardianReport`:
- Covers 7 days ending on `reportDate` in the configured timezone.
- Includes `totalScheduled`, `totalCompleted`, `completionPercentage`, `categoryBreakdown` across all 6 categories, `missedAndUnanswered`, `dailyCheckinHistory`, `guardianAttentionAlerts`, `alertAcknowledgments`, and `wellbeingTrends`.
- Configurable day of week, delivery time, timezone, and enable/disable toggle via `saveGuardianReportPreferences`.

---

## 10. Emergency SOS

Implemented in `functions/src/emergencySos.ts`, `triggerEmergencySos`, `listGuardianEmergencyEvents`, `resolveEmergencySos`, `src/App.tsx` (`SosCard`), and `GuardianReminderDashboard.tsx`:
- Records `seniors/{seniorId}/emergencyEvents/{eventId}` with server timestamp, authorized guardians, and `deliveries/{guardianUid}` records.
- Sends `SWAYAM — URGENT ASSISTANCE REQUEST` with `✅ YES` / `❌ NO` buttons to primary guardians, with fallback `notificationJobs` records and explicit local emergency guidance (`112` / `108`).
- Backup guardians are escalated if a guardian responds `❌ NO`.

---

## 11. Firebase Cloud Functions

New/updated Cloud Functions v2 (`asia-south1`) in `functions/src/index.ts`:
- `telegramWebhook` (`onRequest`, secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`)
- `getTelegramStatus`, `createTelegramLinkToken`, `disconnectTelegram`, `sendTelegramTestNotification`
- `saveReminder`, `respondToReminderOccurrence`, `listSeniorRemindersAndOccurrences`, `processReminderSchedules` (`onSchedule`, every 1 min)
- `listGuardianSeniorsAndReminders`, `guardianCreateReminder`, `guardianEditReminder`, `guardianDeleteReminder`, `sendGuardianUpcomingSummaryToTelegram`
- `getGuardianReports`, `saveGuardianReportPreferences`, `sendGuardianReportToTelegram`, `dispatchGuardianReports` (`onSchedule`, every 5 min)
- `triggerEmergencySos`, `listGuardianEmergencyEvents`, `resolveEmergencySos`

---

## 12. Firestore Collections

- `seniors/{seniorId}/reminders/{reminderId}`
- `seniors/{seniorId}/reminderOccurrences/{occurrenceId}`
- `seniors/{seniorId}/emergencyEvents/{eventId}` & `deliveries/{guardianUid}`
- `seniors/{seniorId}/guardianGrants/{guardianId}`
- `seniors/{seniorId}/checkins/{checkinId}` & `auditEvents/{eventId}`
- `users/{uid}.telegram` & `users/{uid}/reportPreferences/{seniorId}`
- `telegramLinkTokens/{tokenHash}`
- `telegramChatIndex/{chatId}`
- `telegramActions/{actionId}`
- `telegramWebhookUpdates/{updateId}`
- `guardianReportDeliveries/{deliveryKey}`
- `notificationJobs/{jobId}`

Composite indexes added in `firestore.indexes.json` for `collectionGroup('reminders')`, `collectionGroup('guardianGrants')`, and `collectionGroup('reminderOccurrences')`.

---

## 13. Authentication & Authorization

- Firebase Auth custom claims (`role: 'senior' | 'guardian' | 'support' | 'unassigned'`).
- Every guardian callable and Telegram callback verifies `guardian` role + `seniors/{seniorId}/guardianGrants/{guardianUid}` (`status === 'approved'` and scope check where applicable).
- `firestore.rules` restricts `reminderOccurrences` and `emergencyEvents` to read-only for the elder or approved guardian and denies all client writes (`allow write: if false`).

---

## 14. Environment Variables

- **Frontend (`.env.local`, gitignored):** `VITE_FIREBASE_*` only (zero AI/Telegram/Meta secrets).
- **Backend (`functions/.env.local` & Firebase Secret Manager):**
  - `TELEGRAM_BOT_TOKEN` (Secret Manager)
  - `TELEGRAM_WEBHOOK_SECRET` (Secret Manager)
  - `TELEGRAM_BOT_USERNAME` (optional env var; auto-resolved via `getMe` if omitted)

---

## 15. Telegram Webhook Configuration

```powershell
curl.exe -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" `
  -H "Content-Type: application/json" `
  -d '{"url":"https://asia-south1-swayam-sahayak.cloudfunctions.net/telegramWebhook","secret_token":"<TELEGRAM_WEBHOOK_SECRET>","allowed_updates":["message","callback_query"]}'
```

---

## 16. Deployment Instructions

```powershell
firebase functions:secrets:set TELEGRAM_BOT_TOKEN --project swayam-sahayak
firebase functions:secrets:set TELEGRAM_WEBHOOK_SECRET --project swayam-sahayak
npm run build
firebase deploy --only firestore:rules,firestore:indexes,functions,hosting --project swayam-sahayak
```

---

## 17. Automated Test Results

Executed after the final edit:
- `npm run typecheck`: **passed** (0 errors)
- `npm test`: **passed** — **6 test files, 19/19 tests passed** (`appStore.test.ts`, `auth.test.ts`, `consentStore.test.ts`, `firebaseClient.test.ts`, `profileStore.test.ts`, `wakeWord.test.ts`)
- `npm run build`: **passed** (`tsc -b && vite build`)
- `npm --prefix functions run typecheck`: **passed** (0 errors)
- `npm --prefix functions test`: **passed** — **21/21 tests passed** across:
  - `authorization.node-check.js` (3 tests)
  - `telegram.node-check.js` (5 tests)
  - `reminders.node-check.js` (5 tests)
  - `guardianReminders.node-check.js` (2 tests)
  - `guardianReports.node-check.js` (4 tests)
  - `emergencySos.node-check.js` (2 tests)

---

## 18. Live Integration Test Results

- **Telegram Bot API (`getMe`):** Verified **`200 OK`** for `@AurapositiveBot` (`id: 9246076860`) using the configured `TELEGRAM_BOT_TOKEN`.
- **Firebase Deployment / Live Webhook:** Not yet executed because the currently authenticated Firebase CLI account does not have access to `swayam-sahayak` (`npx firebase projects:list` lists only `slotify-6c50f` and `unignored-fc171`), and `https://asia-south1-swayam-sahayak.cloudfunctions.net/telegramWebhook` currently returns `404`.

---

## 19. Remaining Limitations

1. **Firebase Project Access:** Sign in with an account that owns/edits `swayam-sahayak` (`npx firebase login --reauth`) to deploy `firestore:rules`, `firestore:indexes`, `functions`, and `hosting`, set Secret Manager secrets, and register the live Telegram webhook.
2. **Emulator Rules Tests:** `npm run test:rules` was not re-run in this session; run it in an environment with Firebase Emulators + Java available before production cutover.
3. **Gemini Key:** `GEMINI_API_KEY` in `functions/.env.local` is currently empty (only affects live AI voice/document analysis, not the deterministic Telegram YES/NO bot).
