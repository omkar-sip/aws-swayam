# Swayam — Hackathon Submission Checklist & Rubric Pack

Use this checklist to verify all **Scope & Required Deliverables** before submitting.

---

## Mandatory Hackathon Deliverables

### 1. Live Prototype (AWS Free Tier — Accessible Through Demo Day)
- **Live AWS Amplify URL:** https://main.d3fbf274l3g34n.amplifyapp.com
- **Backup Firebase Hosting URL:** Verify existing Firebase Hosting & Cloud Functions (`asia-south1`, project `swayam-sahayak`) remain live
- [ ] Confirmed `main.d3fbf274l3g34n.amplifyapp.com` added to **Firebase Console → Authentication → Settings → Authorized domains**
- [ ] Confirmed SPA `200 (Rewrite)` rule saved in **Amplify Console → Hosting → Rewrites and redirects**
- [ ] Captured **Amplify Deployment Success Screenshot** (green Provision / Build / Deploy + live URL)

### 2. Idea Brief *(Ready for Submission Form)*
- **The Problem:** Millions of older adults in India manage daily medicines, lab reports, food labels, and routines while living independently or with busy/distant families. Existing health apps rely on tiny English-only UIs and unconsented tracking—causing confusion, missed routines, and caregiver anxiety.
- **Who It's For:** Indian seniors (supporting **English, Hindi, Marathi, and Kannada**) who need calm, voice-first guidance, and their trusted family guardians who want safe coordination without invading privacy.
- **How Our Solution Works:**
  1. **Voice-First Companion (Home):** Tap the 3D voice orb (or use wake-word / typed fallback) for conversational check-ins and reminders with explicit confirmation before any action is saved.
  2. **Smart Camera (Camera):** Scan **Prescriptions**, **Food Labels (Label Analyzer)**, or **Lab Reports** for structured, readable, plain-language explanations with voice playback and explicit safety disclaimers.
  3. **Routine & Consent-First Family Care (Profile):** 6-category daily reminders, guided looping-GIF wellness exercises with a countdown timer, Urgent Help (SOS), and **senior-controlled guardian sharing** (scoped, revocable one-time invites + optional YES/NO Telegram alerts).
  4. **Guided Auto-Tour:** Automatically launches `Take a tour` after sign-in so elders immediately understand every control.
- **Impact:** Bridges India's language and digital-accessibility divide for seniors across 4 Indian languages while enforcing strict ethical guardrails (no diagnosis, no prescription modification, no autonomous medicine substitution or purchases).

### 3. Build Summary *(AWS Services Used & Why)*
- **AWS Amplify Hosting (AWS Free Tier):** Hosts and continuously builds/deploys the React + Vite + TypeScript PWA (`dist/`) from GitHub `main` via [`amplify.yml`](./amplify.yml). Chosen for zero-ops CI/CD, global HTTPS CDN delivery, branch-scoped environment variables (`VITE_FIREBASE_*`), and SPA rewrite routing (`/guardian`, `/reminders`, `/telegram`, `/onboarding`) so refreshes never 404.
- **Amazon S3 Upload Preparation Adapter (Free Tier Ready):** Isolated private upload preparation module ([`src/lib/awsUploadService.js`](./src/lib/awsUploadService.js)) for future `prescription`, `food`, and `lab` images using sanitized `private/uploads/{userId}/{category}/...` keys, `AES256` server-side encryption headers, MIME/size checks, and pre-signed `PUT` URL support (with deterministic mock fallback and zero frontend credentials).
- **Supporting Backend (Firebase Auth, Cloud Firestore, Cloud Functions v2 in `asia-south1` Mumbai):** Powers identity, custom-claim role provisioning (`senior` / `guardian`), deny-by-default consent-scoped security rules, voice orchestration, document explanation, and Telegram YES/NO notifications seamlessly from the AWS Amplify domain.

### 4. Code Repository
- **GitHub Repository URL:** https://github.com/omkar-sip/aws-swayam
- [ ] **Confirm repository visibility is set to Public** (GitHub → Settings → General → Danger Zone → Change visibility → Public)
- [ ] Confirm zero secrets or real personal health data exist in the repository

### 5. Demo Video (Under 3 Minutes)
- [ ] Video recorded and uploaded (under **03:00**)
- [ ] Covers every required rubric prompt:
  1. **0:00–0:25 — The Problem:** Why Indian elders struggle with small English health UIs, dense prescriptions/labels, and distant family worry.
  2. **0:25–0:45 — Who It Helps:** Indian seniors (`EN / HI / MR / KN`) and trusted family guardians.
  3. **0:45–2:05 — Live Prototype Walkthrough (`https://main.d3fbf274l3g34n.amplifyapp.com`):**
     - Sign in → automatic **Take a tour** walkthrough
     - Multilingual Voice Orb check-in + confirmation flow
     - Camera (**Prescription**, **Food Label**, **Lab Report**)
     - Profile (**6-category Reminders**, **Guided Activities** timer, **Consent-First Guardian Sharing**)
  4. **2:05–2:35 — Impact & Safety Guardrails:** Accessibility in 4 languages, senior-controlled revocable consent, zero diagnosis/prescription changes.
  5. **2:35–2:55 — Why Most Families Need Swayam:** Every household has aging parents/grandparents navigating prescriptions and daily routines—Swayam turns technology into a calm, respectful family companion on AWS.

---

## Test Accounts & Live Verification (Synthetic Non-Production Only)

> Never use real patient or real personal health data in test accounts or demo recordings.

- [ ] **Test Senior Account:** `______________________________` *(verified role: `senior`)*
- [ ] **Test Guardian Account:** `______________________________` *(verified role: `guardian` via invite)*
- [ ] Sign-in & sign-out verified on `https://main.d3fbf274l3g34n.amplifyapp.com`
- [ ] Firestore reads & writes verified from Amplify URL
- [ ] Direct browser refresh verified (HTTP 200) on `/guardian`, `/reminders`, `/telegram`, `/onboarding`
- [ ] Mobile viewport layout verified (360×780 / 390×844, 3 bottom tabs: Home, Camera, Profile)
- [ ] **Final Hackathon Portal Submission:** Paste Live URL, GitHub Repo URL, Idea Brief, Build Summary, and Demo Video link before deadline
