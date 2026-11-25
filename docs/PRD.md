# Swayam product baseline

Source of truth: [`../SWAYAM_PRODUCT_REQUIREMENTS.md`](../SWAYAM_PRODUCT_REQUIREMENTS.md), version 1.0, updated 25 November 2026.

## Scope for the current build

Swayam is a mobile-first React/Vite/TypeScript PWA for older adults and trusted guardians in India. It is an assistive companion for communication, reminders, document explanation, and family coordination. It is not a diagnostic device, prescriber, emergency dispatcher, autonomous pharmacist, or substitute for a clinician.

The product has exactly three primary destinations: Home, Camera, and Profile. Home is conversation-first. Camera exposes Prescription, Food label, and Lab report modes. Profile contains history, reminders, accessibility, privacy, guardian sharing, help, and clearly marked future commerce.

## Non-negotiable safety rules

- One clear action at a time.
- No consequential action without informed confirmation.
- Every voice action has a visible text fallback and every generated document result is readable before playback.
- Guardian access is off by default, scoped, visible, and revocable.
- Never infer a diagnosis, alter a prescription, recommend a dose change, or claim live medicine availability.
- Do not commit secrets or real personal health data.

## Current acceptance targets

- `FR-001`: three-tab responsive app shell at 360px and desktop.
- `FR-002`: four locales with translated UI keys and readable large text.
- `FR-010`: visible mock push-to-talk start/stop/cancel states plus text fallback.
- `FR-013`: readable result with listen/pause/replay affordances.
- `FR-030`: three camera modes with accessible tap/keyboard selection and mock analysis.
- `FR-060`: uncertainty and urgent-help language is explicit; no clinical certainty.
