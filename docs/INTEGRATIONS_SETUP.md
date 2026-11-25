# Integration setup checklist

All integration keys belong in ignored `functions/.env.local` or Google Secret Manager. The browser only calls Firebase Functions and never receives these values.

## Current deployed endpoints

- Health: `https://asia-south1-swayam-sahayak.cloudfunctions.net/health`
- Meta webhook: `https://asia-south1-swayam-sahayak.cloudfunctions.net/metaWebhook`
- Region: `asia-south1`

## Sarvam voice

Copy `functions/.env.example` to `functions/.env.local`, then replace only:

- `SARVAM_API_KEY`
- `SARVAM_STT_MODEL`
- `SARVAM_TTS_MODEL`

Keep the provider behind the `voiceTurn` contract. Add the selected model only after testing English, Hindi, Marathi, Kannada, code-mix, pauses, stutters, negation, reminder times and medication names. The current deterministic response is the safe fallback.

## Meta WhatsApp Cloud API

In the Meta developer console, configure the callback URL to the deployed `metaWebhook` endpoint and use the value of `META_VERIFY_TOKEN` as the verification token. Configure:

- `META_ACCESS_TOKEN`
- `META_APP_SECRET`
- `META_VERIFY_TOKEN`
- `META_PHONE_NUMBER_ID`
- `META_WABA_ID`
- `META_GRAPH_API_VERSION`
- `META_TEMPLATE_REMINDER_NAME`, `META_TEMPLATE_WEEKLY_SUMMARY_NAME`, `META_TEMPLATE_HELP_REQUEST_NAME`

Set `SWAYAM_WEBHOOK_MODE=disabled` outside local emulator tests. The webhook rejects unsigned POST requests unless `SWAYAM_WEBHOOK_MODE=mock` is explicitly enabled for a local synthetic test. It deduplicates by provider event ID and keeps delivery states separate from delivery confirmation.

## Reminder and guardian workflow

1. `createReminderProposal` creates a senior-owned proposal.
2. Guardian proposals require an approved `reminders` consent scope.
3. `reviewReminder` is senior-only and is the only approval transition.
4. `createGuardianSummary` rechecks the `checkins` scope before queueing a minimal summary.
5. `dispatchNotificationJobs` sends only queued jobs with a linked WhatsApp recipient; missing recipient/provider configuration becomes an explicit blocked state.

## Camera and commerce

`analyzeDocument` currently returns synthetic, provenance-labelled fixtures with uncertainty. Do not connect OCR or vision credentials until the privacy and safety review is complete. Commerce remains disabled until an eligible partner, catalog contract, prescription policy, support owner and checkout review are documented in `ONDC_FEASIBILITY.md`.

## API inventory

| Capability | Required service/configuration | Placeholder keys |
|---|---|---|
| Identity and protected data | Firebase Auth, Firestore, Storage, Functions, App Check | `VITE_FIREBASE_*`, `VITE_FIREBASE_APPCHECK_SITE_KEY`, `SWAYAM_ENFORCE_APPCHECK` |
| Indian-language voice | Sarvam STT/TTS or approved replacement | `SARVAM_API_KEY`, `SARVAM_STT_MODEL`, `SARVAM_TTS_MODEL` |
| Optional reasoning | Gemini or approved reasoning provider | `GEMINI_API_KEY` |
| Optional voice fallback | ElevenLabs or approved TTS provider | `ELEVENLABS_API_KEY` |
| WhatsApp inbound/outbound | Meta WhatsApp Cloud API, approved templates, callback URL | `META_ACCESS_TOKEN`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_PHONE_NUMBER_ID`, `META_WABA_ID`, `META_GRAPH_API_VERSION`, `META_TEMPLATE_*` |
| Reminder dispatch | Cloud Scheduler currently; Cloud Tasks can be enabled for durable per-occurrence work | `GOOGLE_CLOUD_TASKS_QUEUE`, `GOOGLE_CLOUD_TASKS_LOCATION` |
| Monitoring | Approved error/cost monitoring provider | `SENTRY_DSN` |
| Optional commerce | Approved ONDC buyer partner only | `ONDC_PARTNER_*`, `ONDC_BAP_*` |

Webhook URL is configuration, not a secret: `META_WEBHOOK_URL` points to the deployed `metaWebhook` Function. Firebase Messaging/FCM does not need a browser API key beyond the Firebase project configuration and should remain server-authorized for sensitive notifications.
