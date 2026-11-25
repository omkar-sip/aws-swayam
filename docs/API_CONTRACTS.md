# API contracts

External providers are backend-only integrations. Credentials are placeholders in `functions/.env.example`; no provider secret is accepted by the browser.

## Planned boundaries

- `POST /voice/sessions`: backend-owned session creation; client must never receive provider secrets.
- `POST /checkins/confirm`: accepts a server-issued confirmation token and a self-reported payload only.
- `POST /documents/analyze`: accepts an authorized private media reference and a mode enum; output must preserve printed values and uncertainty.
- `POST /reminders/proposals`: creates a proposal, never an unapproved side effect.
- `POST /voiceTurn`: server-owned deterministic voice turn; returns transcript, candidate intent and a short-lived confirmation token.
- `POST /confirmCheckin`: consumes a server-issued token and writes only a confirmed self-reported check-in.
- `POST /analyzeDocument`: synthetic-first document schema with provenance and uncertainty fields.
- `POST /createReminderProposal`: senior or consented guardian proposal; guardian proposals require senior review.
- `POST /reviewReminder`: senior-only approve/reject transition.
- `POST /createGuardianSummary`: rechecks `checkins` consent, writes a minimal summary and queues optional WhatsApp delivery.
- `GET/POST /metaWebhook`: Meta challenge verification, signed event intake, provider-ID dedupe and normalized intent/status records.

These are planning contracts only. Do not implement or call them until SW-003 establishes identity, authorization, idempotency, and audit behavior.

## Provider adapters

- Sarvam STT/TTS: `SARVAM_API_KEY`, `SARVAM_BASE_URL`, `SARVAM_STT_MODEL`, and `SARVAM_TTS_MODEL`.
- Meta WhatsApp Cloud API: `META_ACCESS_TOKEN`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_PHONE_NUMBER_ID`, `META_WABA_ID`, `META_GRAPH_API_VERSION`, and `META_GRAPH_BASE_URL`.
- Reasoning fallback: `GEMINI_API_KEY`; optional TTS fallback: `ELEVENLABS_API_KEY`.
- Commerce is disabled until an approved partner contract exists: `ONDC_PARTNER_BASE_URL` and `ONDC_PARTNER_API_KEY`.

When provider values are placeholders, voice and document calls use deterministic synthetic responses, Meta delivery jobs become `blocked_provider_not_configured`, and commerce remains disabled. This makes CI and a hackathon demo safe without pretending a live integration exists.

## WhatsApp workflow states

Inbound events are normalized to `inboundIntentEvents/{eventKey}` and deduplicated by a SHA-256 provider event key. Outbound jobs use `queued -> sent_to_provider -> delivered/read` or an explicit `failed_*` / `blocked_*` state. A queued job is never described to the user as delivered.

## Local authorization document contract

The emulator rules use the following synthetic paths:

- `seniors/{seniorId}/guardianGrants/{guardianId}` — owned and approved by the senior; contains `seniorId`, `guardianId`, `status`, and boolean `scopes`.
- `seniors/{seniorId}/checkins/{checkinId}` — senior-owned self-report data; guardian read access requires an approved `checkins` scope.
- `seniors/{seniorId}/documents/{documentId}` — private document metadata; writes are senior-only and reads require an explicit `documents` scope.
- `seniors/{seniorId}/transcripts/{transcriptId}` — private transcript metadata; reads require an explicit `transcripts` scope.
- `roleRequests/{userId}` — user-owned pending onboarding request with `requestedRole` (`senior` or `guardian`) and an invitation reference for guardians. Client create/read is allowed; client approval is denied.

These paths are synthetic test contracts, not a production schema approval. Server-side validation, retention, deletion, and audit event writes are still required before real data.

## Trusted callable contracts

- `requestRole({ requestedRole, guardianInviteId? })` — authenticated user only. `senior` requests are approved by the trusted function; `guardian` requests require a valid short-lived invitation. The function refreshes the Firebase custom claim and writes an audit-friendly role request status.
- `createGuardianInvite({ scopes })` — approved senior only. Creates a seven-day invitation, stores only a token hash, and returns the one-time invitation code to the senior.
- Guardian redemption creates `seniors/{seniorId}/guardianGrants/{guardianId}` with only the invited scopes. The client cannot write an approved grant or custom role claim.

## Auth role contract

- Firebase Auth proves identity through Google, email/password, or phone verification.
- A trusted backend sets the Firebase custom claim `role` to exactly `senior`, `guardian`, or `support`.
- Missing or unknown claims map to `unassigned`; the browser cannot assign or elevate a role.
- Guardian data access still requires the Firestore `guardianGrants` scope and status checks; authentication alone is never sufficient.

## Phase 2 hardening additions

- `revokeGuardianInvite({ inviteId })` — approved senior only. Revokes a pending invitation before redemption; the browser cannot directly change invitation status.
- Trusted role and invitation transitions append minimal audit events under `seniors/{seniorId}/auditEvents`; raw tokens and sensitive payloads are never written to the audit record.
