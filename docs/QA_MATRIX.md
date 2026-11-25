# QA matrix

| Area | Phase 1 evidence | Required before pilot |
|---|---|---|
| Navigation | Three destinations only; Profile contains future capabilities | Manual 360px Android and desktop checks |
| Accessibility | Semantic buttons, labels, focus states, visible live regions, reduced motion CSS | Screen reader, 200% zoom, dynamic text, older-adult usability sessions |
| Locale | English, Hindi, Marathi, Kannada dictionaries with fallback | Native-speaker review and code-mixed voice corpus |
| Safety | Mock copy avoids diagnosis and claims no live products | Clinical/safety review and incident process |
| Privacy | No auth, health data, or provider secrets in client | Firebase rules/emulator, consent/revocation, deletion/export tests |
| Firestore rules | 7/7 emulator tests passed for owner, unapproved guardian, scoped approval, transcript privacy, and revoked scope | Authenticated production-project smoke, revocation-at-send worker test, and privacy review |
| Storage rules | 4/4 emulator tests passed for senior media, unassigned denial, scoped document access, and revoked scope denial | Production-project review and synthetic upload/read smoke |
| Firebase client config | Missing/placeholder env returns an unconfigured status; no client services initialize; 4/4 config tests pass; local emulator endpoints are explicit | Approved project config, Auth providers, App Check, emulator wiring, and environment separation |
| Firebase Auth | Google, email/password, and phone flows are wired; custom claims map to approved roles only; email verification and password recovery are wired; 2/2 claim tests pass | Test-account sign-in on each provider, reCAPTCHA/phone recovery, disabled-user handling, and unassigned-data denial |
| Role onboarding | Unassigned users see “For myself” / “Trusted guardian”; guardian requests require an invitation reference; 6/6 rules tests pass | Trusted approval function, invitation verification, senior confirmation, revocation, and consent ledger |
| Consent invitation | Senior scope selection defaults to all-off; invite token is hashed server-side; guardian grant uses only selected scopes | Functions emulator/live smoke test, one-time redemption, expiry, replay, revocation, and App Check |
| Camera | Mock capture/analyze state only | OCR provenance, uncertainty, crop/retake, malicious-image fixtures |
| Voice | Mock listening and browser speech playback only | STT benchmark, confirmation tokens, cancellation/retry, TTS scorecard |
