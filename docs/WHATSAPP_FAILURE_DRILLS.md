# WhatsApp failure drills

These scenarios are part of G4 verification and must use synthetic accounts only.

| Scenario | Expected behavior |
|---|---|
| Expired Meta token | Job moves to explicit `failed_*`; no claim of delivery; operator alert is recorded. |
| Duplicate provider message ID | Second webhook is acknowledged but does not create a second intent or send. |
| Revoked consent before dispatch | Recheck blocks the job; no outbound message is sent. |
| Invalid recipient | Job becomes `failed_invalid_recipient`; retry is bounded. |
| Delayed scheduler | `notificationJobs` remains idempotent and occurrence keys prevent duplicate sends. |
| Out-of-window reminder | Use an approved utility template or keep queued; never silently send free text. |
| Inbound voice note | Keep disabled until authorized download, transcription, confirmation and retention are reviewed. |
