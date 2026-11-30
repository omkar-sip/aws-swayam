# Swayam — Caring Voice Companion for Older Adults

Swayam is a mobile-first React + Vite + TypeScript PWA designed for older adults and trusted guardians in India. It provides voice-first daily check-ins, prescription/food-label/lab-report camera capture, 6-category reminders, multilingual support (English, Hindi, Marathi, Kannada), and senior-controlled guardian sharing.

> **Safety boundary:** Swayam is an assistive companion only. It does not diagnose medical conditions, modify prescriptions, substitute medicines, or make autonomous purchases.

## Architecture Overview

- **Frontend:** React, TypeScript, Vite, Zustand (`src/`), deployed to **AWS Amplify Hosting** (`dist/`).
- **Auth & Data:** Firebase Authentication, Cloud Firestore, Firebase Storage, and Firebase Cloud Functions v2 (`asia-south1`, `functions/`).
- **Navigation:** Three primary bottom tabs (**Home**, **Camera**, **Profile**) with SPA deep-route support for `/`, `/camera`, `/profile`, `/guardian`, `/reminders`, `/telegram`, and `/onboarding`.
- **Optional AWS S3 Upload Prep Adapter:** `src/lib/awsUploadService.js` provides an isolated pre-signed S3 upload preparation contract for future private `prescription`, `food`, and `lab` image uploads (with mock fallback and zero frontend credentials).

## Quick Start (Local Development)

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your Firebase Web App values (`VITE_FIREBASE_*`). Never commit `.env.local`.
3. **Start the dev server:**
   ```bash
   npm run dev
   ```
4. **Typecheck, test, and build:**
   ```bash
   npm run typecheck
   npm run test
   npm run build
   ```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start Vite local development server |
| `npm run build` | Run TypeScript project build (`tsc -b`) and Vite production bundle into `dist/` |
| `npm run typecheck` | Run strict TypeScript check (`tsc -b --pretty false`) |
| `npm run test` | Run Vitest unit test suite in `src/` |
| `npm run preview` | Preview the built `dist/` bundle locally |

## Deployment & Submission Docs

- **AWS Amplify Hosting Guide:** [AWS_DEPLOYMENT.md](./AWS_DEPLOYMENT.md) *(auto-builds from `main` via `amplify.yml`; add your `*.amplifyapp.com` hostname to Firebase Authorized Domains)*
- **Hackathon Submission Checklist:** [SUBMISSION_CHECKLIST.md](./SUBMISSION_CHECKLIST.md)
- **Amplify Build Spec:** [amplify.yml](./amplify.yml)
- **Environment Template:** [.env.example](./.env.example)

