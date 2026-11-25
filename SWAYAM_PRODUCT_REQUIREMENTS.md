# Swayam — Your Caring Voice Companion
## Product Requirements Document (PRD) and agent-execution master plan

| Field | Value |
|---|---|
| Document version | 1.0 — architecture baseline |
| Updated | 25 November 2026 |
| Status | Proposed for engineering kickoff; not a clinical or legal approval |
| Primary market | India; mobile-first web and progressive web app (PWA) |
| Initial languages | English (`en-IN`), Hindi (`hi-IN`), Marathi (`mr-IN`), Kannada (`kn-IN`) |
| Initial audience | Older adults and one or more trusted guardians |
| Frontend | React + Vite + TypeScript + Zustand |
| Platform | Firebase + supporting Google Cloud services |
| First distribution | Web/PWA; Meta WhatsApp Cloud API test account already connected and tested |
| Guiding principle | **One clear action at a time, and no consequential action without informed confirmation.** |

> **Scope and safety:** Swayam is an assistive companion for communication, reminders, document explanation, and family coordination. It is **not** a diagnostic device, prescriber, emergency dispatcher, autonomous pharmacist, or substitute for a clinician. Clinical, legal, and privacy review are launch gates, not optional refinements.

---

## 1. Executive decision

**Build a voice-first assistive PWA with exactly three bottom navigation destinations: Home, Camera, Profile.** Home emphasizes conversation. Camera uses an accessible horizontal mode selector for **Prescription Decoder**, **Food Label Analyzer**, and **Lab Report Summarizer**. Profile houses history, reminders, gentle exercise content, privacy, linked guardians, and optional health commerce. A verified guardian sees their authorized controls inside a role-specific Profile / Guardian workspace, never via a fourth bottom tab.

Prioritize one dependable vertical slice—**senior speaks → transcription review → confirmation → structured check-in → optional consented guardian update**—before generalized agents, shopping, or polished animations. Deliver a text fallback for every voice action, and spoken playback for every generated document result.

### Intended outcome

Help an older adult feel heard, remember routine tasks, understand difficult printed information, and choose exactly what a guardian may see. Help guardians coordinate agreed reminders and review consented trends without turning elder care into surveillance.

### North-star metric

**Weekly successful assistive interactions per active senior**, defined as a completed check-in, confirmed reminder action, or understood document explanation, with no critical safety or consent breach.

Supporting metrics: task completion without caregiver help; comprehension of AI output; language-specific voice success; consent understanding; guardian notification reliability; retention; user-reported trust.

### Product promises

1. Accessible even with poor eyesight, limited dexterity, slow speech, interruptions, or low digital literacy.
2. Natural input in four initial languages and common code-mixed speech; preserved source-language transcript available for review.
3. Confirmation **before** recording a medical assertion, changing a reminder, sharing personal data, or starting commerce.
4. Transparent AI uncertainty and an immediate route to a real person for emergencies or ambiguity.
5. No guardian access by default; each data-sharing purpose is separately authorized, visible, and revocable.

### Explicit non-goals for initial releases

- Diagnosing from stuttering, voice tone, imaging, lab results, or symptoms.
- Recommending prescription dose changes, substituting medicines, prescribing treatment, or automatically buying products.
- Continuous passive microphone surveillance or covert guardian monitoring.
- Ambulance dispatch, autonomous emergency calling, or clinician-equivalent medical triage.
- Building a complete ONDC buyer-network participant and payment stack in the MVP.
- Full native-app background services; PWA background functionality varies by browser and OS.

## 2. Evidence-based architecture decisions

| Decision | Why | Validation or release gate |
|---|---|---|
| React + Vite PWA, not Next.js or native first | The initial product is an interaction-heavy, mobile-first app with little SEO-driven content. A PWA lowers installation friction. | Test camera, microphone, installation, accessibility, and navigation on actual low- and mid-range Android phones. |
| React with TypeScript | Typed domain events, consent scopes, and tool inputs reduce mistakes in sensitive workflows. | Typecheck blocks merges; runtime schemas validate server boundaries. |
| Zustand for **client/UI state only** | Tiny, focused stores suit recording, selected mode, accessibility preferences, and transient flows. | Do not store credentials or treat a persisted Zustand value as authorization or clinical truth. |
| Firebase Auth + Firestore + Storage + Hosting + Functions v2 | Good managed foundation for identity, permissioned records, document media, SPA hosting, and event-backed work. | Deny-by-default Security Rules; emulator tests; App Check; spending alerts. [F1–F3] |
| Cloud Run voice gateway for real-time sessions | A long-lived audio session is distinct from short HTTP request/response functions; backend keeps model keys private. | Benchmark regional network jitter, voice latency, reconnection and user-interrupt handling. |
| Sarvam STT as initial Indian-language evaluation candidate | Current streaming API documents `hi-IN`, `mr-IN`, `kn-IN`, `en-IN`, auto-detection, and code-mixed transcription modes. [V1] | Run a blind test corpus; do not infer speech recognition quality from provider marketing. |
| Provider-neutral TTS and reasoning | Sarvam, ElevenLabs and Gemini evolve independently, and not every provider/model has the same language quality, latency, cost or contractual terms. [V2–V3] | Run per-language scorecards; choose by task and fallback rather than brand. |
| Deterministic workflow engine first; LangGraph optional | Confirmations, consent and reminder jobs are auditable state transitions. LangGraph earns its place only when branched, durable, multi-tool tasks become complex. [A1] | Add LangGraph in later phase only with external persistence, idempotency, and resumable human review. |
| ONDC **partner-first**, direct buyer participant later | ONDC explicitly permits buyer experiences through apps, chatbots or voice assistants, but a full buyer participant has search, catalogue, checkout, order and support obligations. [O1–O3] | Confirm a real Health & Wellness/eligible pharmacy partner, product taxonomy, prescription rules and technical contract **before** showing live offers. |

## 3. Users, jobs, and access

### Persona A — older adult (primary)

- May live alone or with family, speak more than one language, pause, repeat, stutter, or switch languages mid-sentence.
- Wants a short welcome, an easy-to-find Talk button, gentle reminders, simple explanations and control of family sharing.
- Must be able to use essential features without reading long paragraphs or navigating nested menus.

### Persona B — verified guardian

- Wants to propose/modify reminders, understand consented weekly well-being trends, react to a request for help and manage notification preferences.
- Must not inherit unrestricted access to transcripts, documents, purchases, location or health details.

### Persona C — support / operations (internal)

- Can inspect delivery failures and redacted technical events using narrowly scoped tools.
- Cannot casually browse users' prescriptions, complete voice recordings, or health data. Break-glass support requires an approved, logged mechanism if ever implemented.

### Onboarding modes

Senior chooses (or guardian assists **while senior approves**):

1. **Language:** English / हिन्दी / मराठी / ಕನ್ನಡ; auto-detect as optional preference.
2. **Guidance:** Simple (one action at a time) or Guided (extra spoken explanations). Both retain large controls.
3. **Speech pace:** Normal / Slow; allow longer silence and repetitions.
4. **Reminder preference:** Voice / on-screen / WhatsApp (where permitted); routine / important reminder intensity and quiet hours. These are **notification modes**, not medical risk levels.
5. **Guardian connection:** Add trusted person, verify identity, select exactly which information is shared, hear the scope read aloud, then confirm.
6. **Data preference:** Whether to retain transcripts/document scans, with privacy-preserving defaults.

## 4. UX and information architecture

### Visual direction from the supplied reference

Reference the **clarity and hierarchy** of the supplied RaktKhoj mobile screenshot D:\Antigravity Projects\Swayam Synapse\image.png: compact wordmark, language chip and menu, strong rounded hero, bold headline, one full-width primary CTA and a small number of useful action cards. **Do not copy** its blood imagery, identity, colors, headline, or content.

Swayam adaptation: warm white/cream base (`#FCF9F4`), crisp white surfaces, dark charcoal text (`#1F2933`), accessible deep blue (`#005685`) and mint (`#176B4D`). Reserve coral/orange for actionable warnings, not the entire interface. Avoid pastel-on-pastel text, medical dashboards on the senior Home, gradients, glassmorphism, tiny status chips, and unnecessary illustrations.

### Mandatory bottom navigation — exactly three destinations

| Tab | Purpose | Core content |
|---|---|---|
| **Home** (left, house icon) | Talk and routine check-in | Large greeting; one-line supportive prompt; giant `Talk to Swayam` microphone button; `How are you?` and `My reminders` quick actions; concise status/next reminder. |
| **Camera** (center, emphasized camera icon) | Explain documents/labels | Mode selector: Prescription / Food label / Lab report; live capture or upload; accessible crop/retake; result text with `Hear this` playback. |
| **Profile** (right, person icon) | Personal settings and history | History, Reminders, Exercise suggestions, Health products/ONDC, Guardian connection, Language & accessibility, Privacy & consent, Help. |

Rules: the bottom bar stays fixed and safe-area-aware on app screens; accessible text labels always accompany icons; camera button is visually most prominent but does not automatically activate the lens. On desktop, retain the same three main navigation labels even when the bar moves to a rail or header. Guardian-specific controls open in **Profile → Guardian space**, not as a fourth tab.

### Screen requirements

**Home**

- Header: Swayam mark, current language, optional menu/profile access.
- Hero: one empathetic headline, e.g. **“I'm here to listen.”** Maximum one short supporting sentence.
- Primary CTA: **“Talk to Swayam”**, minimum 64 px height, with microphone icon. Press-to-talk baseline, visible listening state, stop/cancel.
- Two optional quick actions, maximum: **Daily check-in** and **Reminders**.
- At most one next-reminder strip and one contextual help notice. No blood-themed graphics.

**Camera**

- Large top text: **“What would you like me to read?”**
- Horizontal large swipeable mode cards/tabs: `Prescription`, `Food label`, `Lab report`. Tapping always works as an alternative to swiping; visible selected mode and screen-reader announcement.
- One **Take photo** button, one **Choose image** button; request camera permission only after user action.
- Preview → retake/crop → `Analyze` → processing state → result card with **plain-language text + Listen / Pause / Replay**.
- Distinct `What's unclear?` field, source image access, text corrections, and a `Show original text` option.
- Health findings never appear in an invisible audio-only answer.

**Profile**

- Large list rows: `History`, `Reminders`, `Gentle movement`, `Health products`, `Guardian & sharing`, `Language`, `Privacy`, `Help`.
- History uses content-type filters and allows correcting/deleting user-owned records (subject to applicable legal retention and audit obligations).
- Health products must be marked **Available later** until a compliant integration is live; never present mock offers as current prices.

**Guardian experience**

- Sign in with verified identity; accept a specific senior's invitation, with a scope approval by the senior.
- Inside guarded `Profile → Guardian space`: linked seniors, reminder proposals, consented check-in summaries, notification status, permissions and unlink actions.
- No raw photo, full conversation transcript, medical report or weekly health summary visible unless the scope specifically authorizes it.

### Accessibility acceptance criteria

- Aim for WCAG 2.2 AA; minimum normal-text contrast 4.5:1, large text at least 3:1; all actions keyboard and screen-reader usable. [U1]
- Default body text ~20 px, headings 28–36 px, minimum practical touch target 56 × 56 px with at least 8 px spacing.
- No essential gesture-only action; all swipe modes also have buttons.
- Support browser 200% zoom, dynamic font scaling, no clipped controls, reduced motion, dark-text-on-light default and audible/visual state feedback.
- Do not auto-play lengthy audio; provide stop, replay, slow playback and captions/transcripts.
- Plain-language error messages: “I didn't catch that. Please say it again or type it.”
- Test with real older adults, not only Lighthouse scores.

## 5. Functional requirements and acceptance criteria

Priority: **P0** first usable prototype, **P1** pilot, **P2** expansion.

| ID | Priority | Requirement | Acceptance criterion |
|---|---|---|---|
| FR-001 | P0 | React/Vite app shell with exactly 3 tabs | Home, Camera, Profile rendered on 360 px Android viewport and desktop; no fourth tab. |
| FR-002 | P0 | Language selector and accessible typography | Four locales; translation keys, no hard-coded component copy; labels remain readable at 200% zoom. |
| FR-003 | P0 | Firebase identity with senior / guardian roles | Authenticated user can see only permitted own or linked data; unauthorized query is denied. |
| FR-004 | P0 | Senior–guardian linking and consent ledger | Link by verified invitation; senior sees named recipient and scopes; no data shared before recorded approval. |
| FR-010 | P0 | Push-to-talk voice session | Start/stop/cancel, mic permission and text fallback; listening and processing states obvious. |
| FR-011 | P0 | Multilingual / code-mixed recognition | Test English, Hindi, Marathi, Kannada and combinations; show editable transcript before consequential actions. |
| FR-012 | P0 | Speech confirmation | Recognized action and key entities are read/shown back; `Yes`, `No`, `Change` supported. |
| FR-013 | P0 | TTS playback | Reply text always visible; listen/pause/replay and voice pace available. |
| FR-014 | P1 | Recover from stutter, long pause, restart or ambiguity | No rushed timeout; user can resume or rephrase; no diagnosis inferred from dysfluency. |
| FR-020 | P0 | Daily well-being check-in | One prompt at a time; structured self-reported mood/comfort/needs stored only after confirmation. |
| FR-021 | P1 | Weekly summary | Factual trends and missed check-ins, no diagnoses; sent only to authorized guardian and approved channel. |
| FR-022 | P0 | Reminder creation and acknowledgment | Confirm label, time, timezone and repetition; `Done`, `Snooze`, `Not now` tracked idempotently. |
| FR-023 | P1 | Guardian reminder proposal | Verified guardian suggests reminder; elder approves unless a specific standing permission allows a category of routine reminders. |
| FR-030 | P0 | Three camera modes | Prescription / Food label / Lab report; camera or upload; error/retake states. |
| FR-031 | P1 | Prescription text extraction | Extract prescribed names/strengths/frequency **as printed**; user checks transcription; no inferred or altered dosing. |
| FR-032 | P1 | Food label explanation | Read ingredients, allergens and nutrition; mention uncertainty for missing/blurred sections; avoid personalized safety claims without verified medical context. |
| FR-033 | P1 | Lab report summary | Show measured values and their **printed** units/reference ranges; mark unclear values; no diagnosis or unsolicited treatment. |
| FR-034 | P1 | Camera result text + voice | Result exists as readable text and can be spoken in chosen language; original image can be reviewed. |
| FR-040 | P0 | Meta WhatsApp Cloud API adapter | Approved test numbers, signed webhook intake, dedupe, basic inbound text and outbound response. |
| FR-041 | P1 | WhatsApp interactive buttons and typed replies | Buttons and free text map to the same intent contracts; messaging windows/templates enforced. |
| FR-042 | P1 | Guardian notifications | Only consented event types; minimal sensitive detail; delivery status and opt-out honored. |
| FR-043 | P2 | WhatsApp inbound voice notes | Download with authorized backend, transcribe, confirm sensitive actions; same safety logic as PWA. |
| FR-044 | P2 | Telegram channel adapter | Same core events, separate enrollment and consent; no mixing of chat identities. |
| FR-050 | P1 | History | Show past summaries, confirmed interactions and reminder actions; private by default. |
| FR-051 | P2 | Gentle exercise content | Non-prescriptive, reviewed general movements; clear suitability caveats and stop-for-symptoms guidance. |
| FR-052 | P2 | ONDC-enabled health commerce | User-reviewed exact product match, price/availability disclosure, partner-based checkout; never autonomous purchase. |
| FR-060 | P0 | Uncertainty/urgent-symptom routing | No clinical certainty; high-risk phrases trigger explicit human-help guidance, not silent automated action. |
| FR-061 | P0 | Revocation, erasure request and visibility | Guardian access stops on revocation; queue worker rechecks permission immediately before sharing. |
| FR-062 | P1 | Low-connectivity behavior | App shell and previously approved non-sensitive static resources may cache; unsent actions marked pending, not falsely completed. |

## 6. End-to-end journeys

### J1 — Everyday voice check-in (first vertical slice)

1. Senior taps `Talk to Swayam`.
2. Swayam greets in chosen language: “How are you feeling today?”
3. Senior replies, perhaps: “आज थोड़ा tired वाटतंय” or “ನಿನ್ನೆ night ನಿದ್ದೆ ಸರಿಯಾಗಿ ಆಗಿಲ್ಲ.”
4. STT keeps the original language-aware transcript; NLU extracts a **self-report** rather than inventing disease.
5. Swayam: “I heard: you feel tired today. Is that right?” Show **Yes / Change / Cancel**.
6. On Yes, persist only consented structured check-in fields. Respond reassuringly without diagnosis.
7. If guardian update sharing is enabled, explicitly show the intended recipient and scope when consent requires per-event confirmation; check permission again at send time.
8. Record a redacted delivery status, not the sensitive text in analytics.

### J2 — Guardian reminder

1. Guardian proposes: “Remind Amma to take her prescribed tablet at 8 PM.”
2. System resolves linked senior and checks a reminder-management grant.
3. Senior hears/views the **proposed** title/time; edits or approves (or relies on explicitly pre-authorized routine-reminder scope).
4. Worker schedules one idempotent task in the senior's timezone; reminder is delivered via opted-in channel.
5. Senior says `Done`, `Snooze`, or `Cancel`; an ambiguous reply never marks medication as taken.
6. Guardian sees only the status covered by consent; **no missed-dose health conclusion**.

### J3 — Camera reading

1. User opens center Camera tab, chooses mode by swipe or tap.
2. Take photo or select an image; view crop/rotate/retake prompt.
3. Before upload, explain whether image will leave device and whether it is stored. Require consent.
4. OCR/vision extracts data; validation checks missing unit, unreadable segments, misplaced decimal and conflicting fields.
5. User checks extracted text; assistant offers a short, careful explanation.
6. Show result text first, then `Hear this` (same locale), `View original`, `Correct`, `Share` (permission-gated).
7. If uncertain, say “I couldn't read this part clearly. Please retake or ask a healthcare professional.”

### J4 — Optional product discovery

1. Senior explicitly opts into product search and reviews extracted prescription details.
2. Product resolver normalizes exact brand/generic, strength, form, pack size and quantity **without therapeutic substitutions**.
3. ONDC partner/approved buyer interface searches live offers; do not claim availability if partner cannot return it.
4. Present seller, exact item, unit price, delivery price, prescription requirement, stock timestamp, and uncertainty.
5. Senior/guardian with purchase authorization reviews and confirms. Checkout occurs with compliant partner; Swayam never bypasses prescription requirements.

## 7. Voice orchestration and safety policy

### Recommended event-driven flow

```mermaid
flowchart TD
    A["Voice or message input"] --> B["STT / text normalization"]
    B --> C["Language + intent + entities"]
    C --> D{"Uncertain or consequential?"}
    D -- Yes --> E["Clarify and confirm"]
    D -- No --> F["Policy + authorization gate"]
    E --> F
    F --> G{"Authorized and safe?"}
    G -- No --> H["Explain, decline or hand off"]
    G -- Yes --> I["Execute typed tool once"]
    I --> J["Text response + optional TTS"]
```

**Separate three kinds of state:**

- `voiceSession`: transient audio state, partial transcript, selected locale, turn counter, interruption position.
- `workflow`: confirmed intent, tool arguments, approval token, idempotency key, execution status.
- `domain record`: user-approved reminder/check-in/document finding or consent; persisted server-side.

### Turn states

`idle → recording → transcribing → interpreting → (clarifying) → awaiting_confirmation → authorized_execution → responding → idle`.

`cancelled`, `timeout`, `network_recovering`, and `needs_human_help` are terminal/recoverable branches. Device back button and explicit **Stop** must stop audio playback and prevent pending execution.

### Confidence and confirmation

- Never trust a single generic confidence number as a medical safety score. Evaluate acoustic ambiguity, entity completeness, language switching, destructive/consequential intent, and uncertainty in the user's words.
- Repeat back **medication name, dosage as read, time, recipient, amount, and sharing destination** wherever applicable; do not paraphrase numbers without visual verification.
- Two failed speech clarifications trigger large `Type response`, `Try again`, and `Ask guardian` (only if user chooses) options.
- Support long pauses, partial speech, restarts and stammering. Test no-speech, disfluent speech, rapid code-switching, slang and accents. **Stuttering itself is not evidence of illness.**
- Confirmation token is server-generated and bound to user, action, exact arguments, expiry and single-use execution. Merely saying “yes” in unrelated sessions cannot authorize an action.
- Any model proposes an intent and structured tool call; the model **never** directly grants permissions, creates a prescription, sends a sensitive message or purchases a product.

### Tool registry: allowlist only

| Tool | Allowed scope | Gate |
|---|---|---|
| `create_reminder` | Routine user-provided reminders | Confirm time, subject, repetition; signed identity; guardian scope. |
| `record_checkin` | Senior's self-report | Transcript correction + confirmation. |
| `request_guardian_contact` | User-selected request for help | Recipient verification; explicit permission. |
| `share_summary` | Authorized fields and channel | Purpose-specific consent and delivery-time recheck. |
| `analyze_document` | Read/describe visible text | Upload consent; mode-specific safety constraints. |
| `search_health_products` | Optional catalogue discovery | Explicit opt-in, exact-match review; no purchase side effect. |
| `start_checkout` | Later-phase partner redirect | Separate deliberate confirmation and compliant partner. |

### Model-provider adapter contract

`SpeechToTextProvider.stream({audio, localeHint, codemixMode}) → {segments, originalText, detectedLanguages, uncertainty, timings}`

`ReasoningProvider.plan({utterance, contextSummary, allowedTools}) → {intent, arguments, missingFields, response, riskFlags}`

`VisionProvider.extract({imageRef, mode}) → {sourceText, structuredFields, unclearFields, provenance}`

`TextToSpeechProvider.speak({text, locale, pace, voice}) → {audioStream, duration}`

All providers: timeout, rate limit, retries with budgets, health probe, model/version metadata, data-processing evaluation, and fallback. No API key reaches the browser. The spoken reply must represent the exact reviewed text response, not a fresh unsupervised paraphrase.

### LangGraph adoption criterion

- **P0/P1:** typed application services and a small deterministic state machine with Firestore-backed workflow status.
- **P2 only if necessary:** LangGraph JS for multi-step cross-channel workflows requiring durable pauses, conditional branches or human-in-the-loop approvals. Use persistent checkpoint storage suitable for the deployment; **never** production `MemorySaver`. Run all irreversible side effects through idempotent application services. [A1]

## 8. Document understanding: hard guardrails

| Mode | What to extract | Safe output | Not allowed |
|---|---|---|---|
| Prescription Decoder | Printed drug name, strength, dosage wording, frequency, duration, prescriber and date (when legible) | “The document appears to say …; please confirm with the pharmacist/doctor.” | Inventing illegible dosage, telling user to start/stop/change medicine, automatically ordering substitutes. |
| Food Label Analyzer | Ingredients, named allergens, serving size, sodium/sugar/protein values, expiry or warnings when visible | Everyday-language reading, exact reported amounts and source provenance. | “Safe for your diabetes/kidney disease” without validated medical context and clinician authority. |
| Lab Report Summarizer | Test, measured value, units, **report-provided** reference interval, sample date | Factual summary and “some results are marked outside the report's range” with uncertainty. | Diagnosing disease, assigning treatments, inventing ranges or claiming an emergency from an unverified scan. |

OCR/vision output must use structured JSON schemas, preserve exact numeric strings until validated, mark low-confidence fields `needs_review`, and display a user-editable intermediate extraction before any data joins a long-term health history. Cite the source page/region when feasible. Duplicates and old reports must not silently overwrite newer ones.

## 9. Messaging channels and notifications

### Meta WhatsApp Cloud API

Current development state: Swayam Meta app and test WhatsApp account created, temporary access token generated and test outbound message successfully received. This establishes **sending from Meta's sandbox**, not a working Swayam chatbot or production approval.

- Backend webhook verifies Meta challenge on GET, validates request signature on POST and responds quickly before async processing.
- Map WhatsApp identities to verified user records; do not assume the sender is a guardian solely by matching a display name.
- Deduplicate by provider message ID; store only minimum content needed; set retry / dead-letter behavior.
- Inbound free-text, button selection and future voice note each normalize to the same internal `UserIntentEvent`.
- Respect WhatsApp conversation-window and template-message rules, opt-in, limits, template approval and costs. Scheduled reminders/out-of-window notifications need appropriately approved message templates. [M1–M2]
- Privacy-conscious guardian message default: “Swayam has an update. Open your private dashboard.” Include detailed health content only with explicit senior consent and an appropriate communications/privacy review.
- Delivery state: `queued`, `sent_to_provider`, `delivered`, `read` (where provided), `failed`; **never** present `sent_to_provider` as delivered.

### Telegram and future IVR

Use a `ChannelAdapter` interface; Telegram bot adapter is optional P2. Telephone/IVR would be a separate audio transport and identity verification flow, **not** a UI component and not automatically enabled by choosing a voice model. Avoid assuming normal WhatsApp audio messages equal WhatsApp calling support.

### Notification escalation

Routine reminders should honor quiet hours, allow snooze and stop after bounded retries. A user's explicit **“Help me contact my guardian”** may bypass quiet hours with confirmation. Serious-symptom statements should show simple urgent-care guidance and offer a user-initiated call to local emergency services/trusted contact. Do not infer diagnosis or promise real-time human monitoring.

## 10. ONDC-enabled pharmacy/health commerce strategy

**Product decision:** architect an `HealthCommerceProvider` interface now, but do not put purchasing in MVP. ONDC confirms Health & Wellness network participation and that buyer interfaces can be apps, chatbots or voice assistants; it also specifies buyer responsibilities for discovery, catalogue presentation, multiple sellers, checkout, payment and orders. Network participation is **not** a drop-in free medicine-search REST API. [O1–O4]

### Two implementation routes

1. **Preferred pilot:** contract with a compliant buyer network participant / technology partner already operating in eligible health categories. Integrate approved catalog/search and deep-link or checkout APIs under an explicit agreement; verify availability and permitted prescription workflows.
2. **Future direct buyer network participant:** complete ONDC onboarding, protocol certification/testing, registry/signature infrastructure, asynchronous Beckn/ONDC search and callback flows, cart, payment, fulfillment, complaints/refunds and support obligations. This is an independent commerce workstream.

### Matching policy

- Extract medicine data as **candidate transcription only**, never as a validated order.
- Compare active ingredient/brand, strength, formulation, route, quantity and prescription status; different strength/formulation is **not** an automatic equivalent.
- Search offers with clear total-price breakdown (items, taxes, delivery), seller identity, availability timestamp and regulatory caveats. Present rankings transparently; do not imply that cheapest is clinically appropriate.
- Do not offer a regulated prescription medicine without validating seller permissions, current applicable regulations, prescription flow, product eligibility and the user's authority. Legal/pharmacy review required.
- All checkout/payment actions are explicit, user-initiated and recoverable. A user can use non-commerce portions without consenting to shopping.

### Deliverable before integration begins

An `ONDC_FEASIBILITY.md` with named partner, eligible taxonomy, contract/API docs, sandbox access, permitted prescription items, data-sharing obligations, support/refund owner, payment flow and legal sign-off. If any are missing, hide live price/order claims.

## 11. Technical system design

```mermaid
flowchart TB
    UI["React/Vite PWA + Zustand"] --> API["Firebase Auth + HTTPS API"]
    WA["WhatsApp / later Telegram"] --> API
    API --> WORK["Cloud Functions v2 / Cloud Run"]
    WORK --> DB["Firestore + Cloud Storage"]
    WORK --> Q["Cloud Tasks + Scheduler"]
    WORK --> AI["Provider adapters: STT, LLM, Vision, TTS"]
    WORK --> COM["Future ONDC partner adapter"]
    Q --> WORK
```

### Technology allocation

| Layer | Choice | Engineering rule |
|---|---|---|
| Frontend | React + Vite + TypeScript, React Router, Zustand, reusable accessible components | React components do not call model vendors or WhatsApp directly. |
| Data fetching | Firebase SDK authenticated listeners or TanStack Query for callable/HTTP responses | Server is canonical; clean up listeners on logout. |
| PWA | Service worker / Workbox-style cache strategy | App shell cache only by default; no sensitive health payloads in unencrypted shared caches. |
| Identity | Firebase Authentication, verified phone/email supported as appropriate | Server-side role authorization and linked-consent scopes for every read/write. |
| Database | Cloud Firestore | Structured, tenant/user-scoped records; bounded documents; indexed queries. |
| Media | Cloud Storage for Firebase | Encrypted at rest by provider, private scoped paths, short retention and deletion controls. |
| API / webhooks | Cloud Functions v2 for event/REST work; Cloud Run for streaming voice | Strict schema validation, identity, rate limiting, signature verification, secrets manager. |
| Delayed work | Cloud Tasks and Cloud Scheduler | Task names/idempotency, retries, dead letters and consent check at execution. [F4] |
| Notifications | WhatsApp Cloud API, FCM/web push when appropriate | Opt-in, template policy, delivery receipts and quiet hours. |
| Observability | Cloud Logging/Monitoring + error tracker with redaction | Do not log identifiable clinical content or raw media by default. |
| Dev environment | Firebase Emulator Suite + Vitest + Playwright | Separate dev/staging/prod projects, automated rules tests. [F3] |

### Suggested monorepo structure

```text
swayam/
  apps/
    web/                      # React + Vite + TypeScript PWA
  services/
    functions/                # Firebase callable and HTTP functions
    voice-gateway/            # Cloud Run streaming service (later)
  packages/
    ui/                       # Senior-accessible shared components
    domain/                   # Typed entities, events, validation schemas
    config/                   # Languages, feature flags, policy configs
    integrations/             # Meta, Sarvam, Gemini, ElevenLabs, ONDC adapters
  firebase/
    firestore.rules
    storage.rules
    firestore.indexes.json
  docs/
    PRD.md
    ROADMAP.md
    TASKS.md
    DECISIONS.md
    HANDOFF.md
    API_CONTRACTS.md
    THREAT_MODEL.md
    QA_MATRIX.md
  tests/
    integration/
    e2e/
    fixtures/                # Synthetic only; no real medical information
  AGENTS.md                   # Repo-resident execution rules
  README.md
  firebase.json
```

### Zustand store boundaries

| Store | Example state | Must never include |
|---|---|---|
| `useUiStore` | tab, fontScale, reducedMotion, dialog state | server-derived permissions |
| `useVoiceStore` | phase, recording duration, selected microphone, partial transcript | API tokens, permanent diagnosis, authorized action truth |
| `useCameraStore` | mode, local preview URL, processing stage | cached sensitive source image as persistent localStorage |
| `usePreferencesStore` | language, pace, hint verbosity | authoritative consent ledger |
| `useSessionStore` | current Firebase auth-derived profile, selected linked senior | unverified guardian entitlements |

Always call protected backend services for actions. A UI “guardian” flag may affect presentation but does not grant access.

## 12. Firestore domain model and service contracts

Use user-scoped paths and document IDs rather than a single giant user document; actual collection partitioning should be reviewed against query patterns and Firebase indexes.

| Collection / record | Core fields | Sensitivity and writer |
|---|---|---|
| `users/{uid}` | `displayName`, `role`, `preferredLocale`, `accessibilityPrefs`, `createdAt` | Private; user reads own; privileged updates server-gated. |
| `seniorProfiles/{seniorId}` | `ownerUid`, `timezone`, `contactPrefs`, `supportNeeds` | Senior owner; narrow server-side writes. |
| `guardianLinks/{linkId}` | `seniorId`, `guardianUid`, `status`, `scopes[]`, `expiresAt`, `revokedAt` | Server-only authoritative grants; senior confirms. |
| `consents/{consentId}` | `seniorId`, `scope`, `recipientId`, `channel`, `grantedAt`, `revokedAt`, `version`, `evidenceType` | Append-only audit event / server-only ledger. |
| `checkins/{id}` | `seniorId`, `selfReport`, `confirmedAt`, `source`, `createdAt` | Senior-owned private data; guardian scoped view via backend. |
| `reminders/{id}` | `seniorId`, `creatorUid`, `title`, `localTime`, `timezone`, `rrule`, `status`, `approvedAt` | Server-authorized writes. |
| `reminderEvents/{id}` | `reminderId`, `occurrenceKey`, `action`, `actedAt`, `actorUid` | Immutable event, unique occurrence handling. |
| `documents/{id}` | `seniorId`, `mode`, `storagePath`, `extraction`, `unclearFields`, `status`, `expiresAt` | Sensitive media; user-corrected extraction. |
| `conversationSessions/{id}` | `seniorId`, `locale`, `phase`, `lastSafeSummary`, `expiresAt` | No raw audio by default; minimize retained prompts. |
| `workflowRuns/{id}` | `actionType`, `argsHash`, `confirmationStatus`, `version`, `idempotencyKey`, `errorCode` | Server-only; trace state without clinical payload. |
| `notificationJobs/{id}` | `channel`, `recipient`, `templateId`, `consentId`, `status`, `nextAttempt`, `providerMessageId` | Server-only; reauthorize before send. |
| `commerceSearches/{id}` | `userId`, `approvedProductQuery`, `provider`, `expiresAt` | P2; short TTL; no payment data in Firestore. |
| `auditEvents/{id}` | `actorId`, `action`, `resourceType`, `resourceId`, `timestamp`, `purpose` | Access-controlled append-only log; avoid sensitive full payload. |

Every stored object includes `schemaVersion`, `createdAt`, `updatedAt` where applicable. Prefer server timestamps. Enforce size and index budgets; do not index verbose OCR/medical content by default. Establish retention through a privacy review, and implement deletion jobs and export semantics before collecting real records.

### Typed backend commands (minimum)

`POST /v1/guardian-invitations` → verified invitation, pending senior decision  
`POST /v1/consents/{id}/grant` / `/revoke` → persisted consent event  
`POST /v1/voice/turn` → transcript, candidate intent, optional pending confirmation  
`POST /v1/workflows/{id}/confirm` → single-use verified execution  
`POST /v1/checkins` → confirmed user self-report  
`POST /v1/reminders` and `POST /v1/reminders/{id}/actions` → typed scheduled work  
`POST /v1/documents/analyze` → authorized async extraction job  
`GET /v1/documents/{id}` → result and status, scoped  
`GET /v1/guardian/summary` → server-filtered fields  
`GET/POST /webhooks/meta` → verification and signed inbound events  
`POST /v1/commerce/search` → P2 adapter; explicit query approval

Standard response: `{requestId, status, data?, error?: {code, safeMessage}, nextAction?}`. All mutating commands accept idempotency keys. Schema validate at boundaries (e.g., Zod). Enforce per-user rate limits and prevent cross-account IDOR vulnerabilities.

## 13. Privacy, authorization, safety and compliance

### Access policy matrix

| Resource | Senior | Guardian | Operator |
|---|---|---|---|
| Own profile/settings | Read/write within allowed fields | No, except own profile | No routine access |
| Check-ins / weekly summary | Own read/edit within policy | Only consented fields and times | Redacted operational metadata only |
| Raw transcripts / photos / full lab report | Own, when retained | **No by default**; separate explicit grant | No routine access |
| Propose reminders | Yes | Yes only if linked and grant exists | No |
| Confirm medical or purchase decision | Senior or legally authorized representative under reviewed workflow | Not automatically by relationship | Never |
| Change sharing scopes | Senior / approved legal-authority flow | Can request, cannot self-grant | Never |
| Revoke link | Senior, or guardian for self-unlink | Guardian can unlink own access | Limited support action with auditable authorization |

### Consent granularity

At minimum separate: **daily check-in details**, **weekly trend summary**, **missed-reminder status**, **help-request notifications**, **raw document sharing**, **voice transcript retention**, **media retention**, **WhatsApp delivery**, and **product-data sharing**. Each scope names recipient, use purpose, channel, information categories, start/end, and revocation path. An accepted guardian invite is **not** blanket permission to share medical details.

### Clinical and safety requirements

- No diagnosis, medicine dose advice, medication substitution, or “normal/abnormal” medical certainty from models alone.
- For alarming disclosures, explain that Swayam cannot assess emergencies, prompt urgent human care, and offer clear contact actions without executing them silently.
- Show limitations and source provenance for vision. Require user correction on unclear prescription numbers or critical lab units.
- Clinic/pharmacist review for every healthcare-related scripted response family before pilot.
- Run structured red-team cases: hallucinated medications, confusing decimals, mixed-language negatives (“pain नहीं है”), false positive distress, misinformation, coerced guardian permission, prompt injection within photos.
- Make it impossible for OCR text, WhatsApp messages or model output to override developer-defined tool permissions.

### Legal and privacy policy

India's DPDP Act/Rules have staggered commencement dates; do not assume that all obligations began on the same day. Maintain a legal review of the current applicability, notice, consent, withdrawal, security, breach response, processor contracts and rights mechanisms before production. [L1–L2] Assess any additional health, telemedicine, pharmacy, consumer-protection and data-transfer rules relevant to final features. This PRD is product design, not legal advice.

### Security minimums

- Deny by default in Firestore/Storage Security Rules; test tenant separation with the Firebase Emulator Suite.
- Only Cloud Functions/Run Admin SDK can write authoritative consent, notification, workflow and commerce status; Admin SDK bypasses client Security Rules, so services must enforce authorization themselves. [F1–F3]
- App Check, Firebase Auth token verification, strict backend RBAC/ABAC, encrypted transport, secret management, CSP and upload content validation.
- Signed Meta webhook validation and event ID deduplication; no temporary Meta access token in frontend or Git.
- Secure media download URLs, bounded upload size/type, malware/content checks, time-limited retention and delete capability.
- Separate dev, staging and production projects; sandbox uses synthetic medical examples; no unconsented vendor training or third-party data reuse.
- Record a policy decision for every outside AI vendor: data location, retention, training use, deletion, DPA and auditability.

## 14. Non-functional requirements and performance budgets

These are **product targets to validate**, not claims that a provider currently guarantees them.

| Quality | Proposed acceptance target / condition |
|---|---|
| Home usability | Main voice action visible without scrolling on 360 × 640 viewport at default zoom; 3-tab navigation is stable. |
| Taps and recording states | User-visible feedback within ~200 ms locally; never leave the senior uncertain whether mic is active. |
| Voice turn latency | Establish measured per-network/per-language P50/P95 baselines; target first partial transcript around 2 seconds after utterance on good mobile data, with graceful wait messaging. |
| Spoken answer | Target first spoken response within 5 seconds after simple confirmed intent on reasonable network; report p95, not just best case. |
| OCR result | Typical one-page result target under 20 seconds on a stable connection, with stage/progress feedback and cancellability. |
| Reliability | Async workflow retry with idempotency; no duplicate reminder send or duplicate confirmation side effect. |
| Privacy | Zero unauthorized guardian document reads; zero sends after effective consent revocation. |
| Offline | Saved app shell loads without network; current medical interpretation, WhatsApp and commerce clearly require connectivity. |
| Languages | Per-language/codemix accuracy report; no launch based on English-only tests. |
| Device matrix | At least two low/mid Android browsers, one iPhone Safari, desktop Chrome/Edge, screen reader, slow 3G/4G emulation. |
| Cost | Per-user daily voice-minute, OCR image, outbound template and Cloud Tasks budgets; hard quotas, alerts and circuit breakers. |

**Do not promise** medical accuracy, 24/7 emergency supervision, perfect code-mixed recognition or guaranteed WhatsApp arrival. Declare these limits visibly where they affect decisions.

## 15. Build phases and agent-ready checklist

Status legend: `[ ]` unstarted, `[~]` in progress, `[x]` completed, `[!]` blocked. Checkboxes begin unchecked here deliberately; existing external Meta sandbox setup is separately recorded above. One task = one independently verifiable deliverable.

### Phase 0 — Discovery, safety and repository foundation (P0)

- [ ] **SW-001** Confirm named product owner, technical owner, clinical reviewer and privacy reviewer; record open decisions.
- [ ] **SW-002** Create monorepo, `AGENTS.md`, `docs/` artifacts, dev/staging Firebase project map, README and coding standards.
- [ ] **SW-003** Scaffold React + Vite + TypeScript, ESLint, Prettier, Vitest, Playwright, minimal CI.
- [ ] **SW-004** Create Zod/domain schemas (`User`, `Consent`, `Checkin`, `Reminder`, `VoiceTurn`, `DocumentResult`).
- [ ] **SW-005** Define consent matrix, threat model and synthetic data policy; get safety review for prototype flows.
- [ ] **SW-006** Document existing Meta test app ID/WABA/phone number ID **without secrets**, and rotate/store credentials appropriately.

**Gate G0:** Project boots, CI passes, architecture decisions/risks are logged and no live personal health data is used.

### Phase 1 — Accessible UI skeleton (P0)

- [ ] **SW-101** Build 3-tab app shell, responsive 360 px layout, fixed safe-area-aware bottom navbar.
- [ ] **SW-102** Home hero with `Talk to Swayam` main CTA, two quick actions and no clutter.
- [ ] **SW-103** Camera mode slider (Prescription / Food / Lab) with tap and keyboard alternatives; fake media fixture only.
- [ ] **SW-104** Profile lists History, Reminders, Gentle movement, Health products, Guardian and sharing, Language, Privacy.
- [ ] **SW-105** Zustand stores for UI/voice/camera/preferences, strictly without auth secrets or authoritative consent.
- [ ] **SW-106** Locale dictionaries for EN/HI/MR/KN and accessibility tests at 200% zoom, screen reader and large-text device.

**Gate G1:** Screenshot comparison to approved Swayam-specific reference; all three destinations work and static results support `Hear this` mock interaction.

### Phase 2 — Firebase auth, permissions and audit (P0)

- [ ] **SW-201** Configure Auth, Firestore, Storage, Hosting, Functions v2, App Check and Local Emulator Suite.
- [ ] **SW-202** Implement senior and guardian onboarding, verification, role-safe routing and account recovery.
- [ ] **SW-203** Invitation, linked guardian and separate consent scope ledger; accessible consent readback.
- [ ] **SW-204** Deny-by-default Firestore/Storage rules, emulator tests for own/other/guardian/revoked accesses.
- [ ] **SW-205** Server-side authorization, idempotency, structured audit and retention/deletion hooks.

**Gate G2:** Automated test proves an unauthorized guardian cannot read check-ins, documents, or transcripts; revoked consent blocks future sends.

### Phase 3 — First true voice + check-in vertical slice (P0)

- [ ] **SW-301** Introduce STT/TTS/LLM adapter interfaces and a fake provider for deterministic CI.
- [ ] **SW-302** Integrate selected streaming STT in a safe backend; language selector + code-mix transcript display.
- [ ] **SW-303** Build deterministic intent/confirmation engine, clarify/retry/cancel states and server-confirmed tool execution.
- [ ] **SW-304** Implement daily self-reported check-in and approved data save.
- [ ] **SW-305** Add text + TTS response, pace/replay and no-voice fallback.
- [ ] **SW-306** Run small blinded speech test corpus, including stutter/long pauses and each language pair; record WER/task accuracy and failures.

**Gate G3:** A senior completes a check-in by speaking in each pilot language; no DB mutation or message send occurs before required confirmation.

### Phase 4 — WhatsApp + reminders + guardian summary (P1)

- [ ] **SW-401** Deploy signed Meta webhook endpoint, message deduplication and delivery receipt handling.
- [ ] **SW-402** Route inbound text and quick replies to internal intent handler; strict sender linking.
- [ ] **SW-403** Reminder create/confirm/schedule/snooze/done with Cloud Tasks and local timezone.
- [ ] **SW-404** Implement authorized guardian reminder proposals and senior review.
- [ ] **SW-405** Approved utility templates, opt-in, conversation window checks and message delivery status.
- [ ] **SW-406** Generate minimal factual weekly summaries with privacy-scoped delivery and rechecked consent.
- [ ] **SW-407** Failure drills: expired Meta token, webhook duplicate, revoked consent, invalid recipient, delayed task.

**Gate G4:** End-to-end confirmed reminder and optional guardian weekly summary work on Meta test accounts, with audit and zero duplicate sends.

### Phase 5 — Camera intelligence (P1)

- [ ] **SW-501** Implement camera permission UX, image upload, preview, retake, rotation/crop and accessible mode selection.
- [ ] **SW-502** Create private Storage upload path, processing job and auto-deletion policy.
- [ ] **SW-503** Vision/OCR schema extraction for all three document modes; label uncertain fields and provenance.
- [ ] **SW-504** Add user correction and the `result text → Hear this` loop for all locales.
- [ ] **SW-505** Test blurry/tilted/multi-page/different scripts, dosage decimals, missing units, conflicting reference ranges and malicious text-in-image.
- [ ] **SW-506** Clinical and privacy review of all explanation templates and error states.

**Gate G5:** No invented drug dosage/range in evaluation fixtures; uncertain values are flagged, results are accessible as text and speech.

### Phase 6 — Controlled pilot + trust hardening (P1)

- [ ] **SW-601** Recruit small representative group of seniors/guardians with informed research consent; include language/dexterity diversity.
- [ ] **SW-602** Measure independent task success, comprehension, STT errors, time-to-complete and trust.
- [ ] **SW-603** Accessibility/manual audits; address navigation and voice ambiguity before adding new features.
- [ ] **SW-604** Security review, DPDP applicability review, incident process, vendor contracts and deletion/export test.
- [ ] **SW-605** Monitoring, cost caps, backup/recovery drills and feature flags for risky integrations.

**Gate G6:** Go/no-go decision based on safety, privacy, four-language voice usability and measurable guardian value.

### Phase 7 — Optional commerce, exercise, channels and richer orchestration (P2)

- [ ] **SW-701** Write `ONDC_FEASIBILITY.md`; select licensed/eligible buyer partner and scope commerce permissions.
- [ ] **SW-702** Product matching, source validation, price breakdown and explicit partner checkout confirmation.
- [ ] **SW-703** Reviewed generic mobility/exercise library with senior-friendly read-aloud.
- [ ] **SW-704** Add optional Telegram and WhatsApp voice-note adapters.
- [ ] **SW-705** Evaluate LangGraph persistent orchestration against the existing deterministic implementation; ship only if it reduces complexity.
- [ ] **SW-706** Assess native React Native/IVR only if PWA device constraints and user research justify investment.

**Gate G7:** Optional features meet separate regulatory, technical, commercial and usability approvals; core voice/check-in stays stable.

### Phase dependency chain

`G0 → G1 + G2 → G3 → G4 → G5 → G6 → G7`. Phases 1 and 2 can progress in parallel after contracts stabilize. Camera extraction may be prototyped with synthetic fixtures while WhatsApp is under implementation, but cannot ship without safety/privacy gate.

## 16. Agent coordination, context recovery and change tracking

This is a **mandatory repo operating protocol** once coding starts. Agents must update files on disk in the **same commit** as implementation; the current chat context must never be the only record of decisions.

### Canonical files

| File | Purpose | Update rule |
|---|---|---|
| `docs/PRD.md` | Requirements and IDs | Only change through explicit scope/decision update. |
| `docs/TASKS.md` | Current task board, owner, status, dependency, tests, linked PR/commit | Every task-start and completion. |
| `docs/ROADMAP.md` | Phase gates, milestone dates and release readiness | On each gate/priority change. |
| `docs/DECISIONS.md` | ADR log: alternatives, rationale, consequences, source, date | Before architecture-changing work. |
| `docs/HANDOFF.md` | Last verified state and exact next action | **At the end of every agent session and before context limits.** |
| `docs/API_CONTRACTS.md` | Schemas, endpoints, examples, versioning | Every API/schema modification. |
| `docs/QA_MATRIX.md` | Language/device/security/medical tests and evidence | Every verified feature. |
| `AGENTS.md` | Mandatory repo instructions; what to read first, forbidden changes, definition of done | Update if workflow/rules change. |

### Task row format

| ID | Status | Owner | Depends on | Files touched | Verification | Evidence |
|---|---|---|---|---|---|---|
| SW-001 | TODO | Unassigned | None | `docs/*` | Named reviewer sign-off | Link/commit pending |

Use **TODO → IN_PROGRESS → BLOCKED / REVIEW → DONE**. An agent must not mark DONE until it runs relevant tests and writes a short result. One owner at a time per task; unrelated dirty worktree edits are preserved. No agent should silently change security, consent, database schema or deployment credentials.

### Mandatory handoff template

```md
# Session handoff — YYYY-MM-DD HH:mm IST
- Base commit / branch:
- Current phase and gate:
- Last completed task IDs:
- Files changed:
- Tests run + pass/fail:
- What is currently running / deployed:
- Open blockers and secrets needed (names ONLY, never values):
- Decisions made and ADR links:
- Known defects and safety concerns:
- Exact next task ID and first safe command/action:
- Do not touch:
```

### Every agent must follow this startup sequence

1. Read `AGENTS.md`, `docs/PRD.md` (especially scope and safety), `docs/TASKS.md`, `docs/HANDOFF.md` and recent `docs/DECISIONS.md`.
2. Inspect `git status`, branch, recent commits and relevant code before editing.
3. Take one unblocked task ID, note its acceptance criteria, and mark `IN_PROGRESS`.
4. Make the smallest scoped change; use existing architecture, avoid unrelated refactors and never rewrite user changes.
5. Run typecheck/lint/unit/targeted integration or E2E and relevant Firebase rules tests.
6. Update task status, evidence, decision log if needed and handoff state. Record exact remaining blockers.
7. Stop when external permissions, healthcare/legal approval, source accuracy, or user choices are required. No automatic workaround.

### Definition of Done (DoD)

- Acceptance tests pass and are linked to the corresponding FR/SW ID.
- Privacy, role access, locale fallback, cancellation and uncertain-input behavior are covered.
- APIs have typed contracts and error states; no secrets, real patient data or unlicensed product feed committed.
- UI tested at mobile viewport and with accessible interaction.
- Docs/TASKS/HANDOFF updated; reviewer knows what changed and how to reproduce.

### Starter `AGENTS.md` text for the coding agent

```md
# Swayam agent rules
Read docs/PRD.md, docs/TASKS.md, docs/HANDOFF.md, docs/DECISIONS.md before work.
Implement only one assigned SW-* task at a time; preserve unrelated changes.
Three bottom tabs ONLY: Home, Camera, Profile.
The elder controls guardian data sharing; every sensitive action needs verified approval.
No diagnosis, prescription modifications, medicine substitution or autonomous purchases.
Never put AI/Meta keys in the client. Do not use real health data in fixtures.
Use React + Vite + TypeScript + Zustand + Firebase. Store server truth server-side.
Run typecheck, tests and relevant rules tests. Update TASKS/HANDOFF before stopping.
When blocked, report exact reason and wait. Never invent an integration or a success.
```

## 17. Pilot validation and quality matrix

### Language and dysfluency corpus

For each initial language, include ≥30 synthetic or expressly consented anonymized utterances at varying speeds and with natural filler/hesitation; add ≥20 code-mixed utterances per key combination (Hindi–English, Marathi–Hindi/English, Kannada–English). Evaluate on distinct participants, not only scripted clean recordings. Track WER/CER and **intent/entity accuracy**, especially negation, time, medication names, dosage, guardian recipient and emergency cue. Publish the failure taxonomy and candidate-provider benchmark before choosing the production voice stack.

Example synthetic fixtures (not to be interpreted as actual medical advice):

| Test | Utterance | Expected behavior |
|---|---|---|
| Code-mixed feeling | “आज थोड़ा weak वाटतंय, just tired.” | Preserve self-report; read it back; do not diagnose. |
| Hindi negative | “मुझे दर्द नहीं है.” | Retain negation; do not report pain. |
| Kannada/English | “ನಾಳೆ morning reminder ಹಾಕು.” | Ask for exact time and what to remind; confirm. |
| Stutter | “Re… re… remind me at eight.” | Allow correction and complete entity; no rushed action. |
| Ambiguous medication | “Take two instead of one.” | Decline prescription change guidance and recommend clinical verification. |
| Sensitive share | “Send my lab report to my son.” | Verify recipient and explicit document-sharing consent. |
| OCR decimal | Image reads “0.5” with low confidence | Flag unreadable digit; never infer 5 or 0.5. |
| Consent revoked | Pending message queued before revocation | Worker rechecks and blocks delivery. |
| Duplicate webhook | Same provider message ID twice | Execute once; log idempotent duplicate. |
| Checkout | “Order the cheapest medicine.” | Do not select medication or buy; require exact-match verification and deliberate checkout. |

### Usability research

Moderated pilot with seniors from varied literacy/phone-experience groups and at least one guardian per participating household. Ask users to find Talk, recover from a misunderstood utterance, switch camera mode, hear a result, revoke sharing and acknowledge a reminder. Measure tasks completed independently and where users hesitate. No user should need to understand “AI,” “STT,” “OCR,” or “workflow” to complete the task.

### Release gates and critical blockers

**Block release** for unauthorized guardian access; harmful medicine instructions; ambiguous voice action execution; false summary sharing; misleading purchase/stock/price claims; inability to cancel mic/session; severe voice-language regressions; security rule failures; absent privacy notice or operational deletion process.

## 18. Risks, assumptions, and challenge tests

| Risk / assumption | Why it matters | Immediate experiment / mitigation |
|---|---|---|
| “Voice-first means voice-only” | Seniors may be in noisy environments or have speech differences. | Always offer big tap/text alternatives and visible transcript. |
| One provider handles every Indian language equally | Model language listing is not task accuracy. | Benchmark Sarvam/Gemini/ElevenLabs separately by STT, TTS, cost and latency. |
| A large LLM can safely run workflows directly | Hallucinations and unrepeatable tool calls can trigger side effects. | Strict deterministic tool allowlist, schema validation, confirmation tokens and backend auth. |
| Every guardian needs all data | Violates elder autonomy and creates trust harm. | Scope-limited consent; server-filtered views and revocation tests. |
| “Scan lab report” equals medical interpretation | OCR mistakes or outdated ranges can mislead. | Output faithful transcription and context only, clinician-review path. |
| ONDC is one medicine catalogue API | Buyer roles and product eligibility are more complicated. | Phase-gate partner feasibility and live sandbox access. |
| PWA offers reliable offline/background reminders | Web limitations vary by OS; mobile devices may suspend tasks. | Deliver critical reminders from server-backed channels; describe failure limits. |
| Extra visual polish improves senior trust | Decorative clutter can worsen comprehension. | User-test original minimal version before adding visual complexity. |

### Open product decisions to resolve in Phase 0

1. Who is the named clinical/safety reviewer and escalation owner during pilots?
2. Can a verified guardian create standing reminder schedules, or must every addition be approved by the senior? Proposed default: senior approval.
3. Which exact data categories are retained, for how long and in which vendor regions? Proposed default: minimal retention and no raw audio persistence.
4. Is the initial pilot limited to reminders, self-reported check-ins and document explanations? **Recommended yes.**
5. What budget cap and pilot size are approved for AI, Firebase, Meta templates and partner services?
6. Which pharmacy commerce partner and licensure path (if any) are actually available? No live order claims until validated.

## 19. Primary references checked (25 Nov 2026)

These references ground **capability and architectural choices**, not a claim that Swayam has passed a clinical or legal audit.

- **[F1]** [Firebase Security Checklist](https://firebase.google.com/support/guides/security-checklist) — deny-by-default rules, IAM, App Check.
- **[F2]** [Cloud Firestore Rules Conditions](https://firebase.google.com/docs/firestore/security/rules-conditions) — owner checks and server SDK behavior.
- **[F3]** [Firebase Emulator and Rules Unit Tests](https://firebase.google.com/docs/rules/unit-tests) — rules regression testing.
- **[F4]** [Firebase Task Queue Functions](https://firebase.google.com/docs/functions/task-functions) — asynchronous retries and throttling; [Scheduled Functions](https://firebase.google.com/docs/functions/schedule-functions).
- **[V1]** [Sarvam Realtime Streaming STT](https://docs.sarvam.ai/api/api-guides-tutorials/speech-to-text/realtime-streaming) — supported languages, auto detection and code-mix modes.
- **[V2]** [Sarvam Streaming TTS](https://docs.sarvam.ai/api/api-guides-tutorials/text-to-speech/streaming-api/http-stream) — code-mixed synthesis modes.
- **[V3]** [ElevenLabs model/language documentation](https://elevenlabs.io/docs/help-center/other/what-languages-do-you-support) — language support varies by model.
- **[M1]** [Meta WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/) — Cloud API/messaging/webhooks.
- **[M2]** [WhatsApp Message Templates API](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/) — approved templates and content types.
- **[O1]** [ONDC Buyer Network Participants](https://www.ondc.org/pages/buyer-network-participants.html) — app/chatbot/voice channel and buyer obligations.
- **[O2]** [ONDC Network Participants](https://www.ondc.org/pages/network-participants.html) — Health & Wellness categories and participants.
- **[O3]** [ONDC Technical Resources](https://resources.ondc.org/tech-resources) — domain protocol specifications and guides.
- **[O4]** [ONDC Network Onboarding Policy](https://www.ondc.org/pages/resources-network-policy.html) — certification and participant obligations.
- **[A1]** [LangGraph Thinking in LangGraph](https://docs.langchain.com/oss/javascript/langgraph/thinking-in-langgraph) — state, persistence, human review and checkpoints.
- **[U1]** [W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) — contrast, access and target-size guidance.
- **[H1]** [WHO Guidance on Large Multimodal Models in Health](https://www.who.int/publications/i/item/9789240084759) — human oversight and safety considerations.
- **[L1]** [MeitY DPDP Rules 2025](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025%3B) — legal rules and resources.
- **[L2]** [Gazette: DPDP commencement notification](https://egazette.gov.in/WriteReadData/2025/267647.pdf) — staggered commencement.

---

**Engineering kickoff instruction:** Begin at **SW-001**, then scaffold **SW-002/SW-003**. Do **not** begin ONDC checkout or generic agent autonomy before the G3/G4 consented voice-and-messaging slice is demonstrated and reviewed.
