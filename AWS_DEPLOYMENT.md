# AWS Amplify Hosting Deployment Guide (Swayam)

This guide deploys the existing React + Vite Swayam frontend to **AWS Amplify Hosting** while keeping **Firebase Authentication**, **Cloud Firestore**, and **Firebase Cloud Functions (`asia-south1`)** fully operational.

---

## 1. Pre-Deployment Checklist

- Confirm all local changes are committed and pushed to your GitHub production branch (`main`).
- Verify `amplify.yml` exists at the repository root and outputs `dist`.
- Have your Firebase Web App credentials ready from **Firebase Console → Project settings → General → Your apps (Web app)**.

---

## 2. Connect GitHub Repository to AWS Amplify

1. Open the **AWS Management Console** and navigate to **AWS Amplify**.
2. Click **Create new app** (or **Host web app**).
3. Choose **GitHub** as the repository provider and click **Next**.
4. Authorize AWS Amplify to access your GitHub account if prompted, then select:
   - **Repository:** `omkar-sip/aws-swayam` (or your connected fork)
   - **Branch:** `main`
5. Click **Next**.

---

## 3. Configure Build Settings (`amplify.yml`)

AWS Amplify automatically detects [`amplify.yml`](./amplify.yml) in the repository root:

```yaml
version: 1
frontend:
  phases:
    preBuild:
      commands:
        - npm ci
    build:
      commands:
        - npm run build
  artifacts:
    baseDirectory: dist
    files:
      - '**/*'
  cache:
    paths:
      - node_modules/**/*
```

Confirm the build output directory is `dist`, then expand **Advanced settings** to add environment variables.

---

## 4. Add Environment Variables in Amplify

In **App settings → Environment variables** (or under **Advanced settings** during initial setup), add the following keys for branch `main`:

| Key | Value / Notes |
|---|---|
| `VITE_FIREBASE_API_KEY` | Firebase Web API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | `<project-id>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID (e.g. `swayam-sahayak`) |
| `VITE_FIREBASE_STORAGE_BUCKET` | `<project-id>.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase Web App ID |
| `VITE_FIREBASE_USE_EMULATORS` | `false` |
| `VITE_FIREBASE_APPCHECK_ENABLED` | `false` (until Amplify domain is registered in App Check) |
| `VITE_DEMO_MODE` | `false` |

> **Security rule:** Never add service-account JSONs, `GEMINI_API_KEY`, `SARVAM_API_KEY`, Telegram bot tokens, Meta secrets, or AWS IAM credentials (`AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`) to frontend environment variables.

Click **Save and deploy** and wait for **Provision → Build → Deploy** to turn green.

---

## 5. Mandatory: Add Amplify Domain to Firebase Authorized Domains

Once Amplify finishes deploying, copy your live domain from the Amplify Console (for example: `main.<app-id>.amplifyapp.com`).

1. Open **Firebase Console** → select your project (`swayam-sahayak`).
2. Go to **Build → Authentication → Settings → Authorized domains**.
3. Click **Add domain**.
4. Paste your Amplify hostname **without** `https://` or trailing slashes (e.g. `main.d1234abcd5678.amplifyapp.com`).
5. Click **Add**.

> **Why this is mandatory:** Without this domain in Firebase Authorized Domains, Google Sign-In popups, Phone OTP reCAPTCHA, and email verification redirects will fail with `auth/unauthorized-domain`.

---

## 6. Configure SPA Rewrite Rule (Prevent 404 on Refresh)

Direct browser loads or refreshes on SPA routes like `/guardian`, `/reminders`, `/telegram`, and `/onboarding` require a rewrite to `/index.html`:

1. In the **AWS Amplify Console**, open your app.
2. In the left sidebar, go to **Hosting → Rewrites and redirects**.
3. Click **Manage redirects** (or **Edit**).
4. Add this rule at the top:
   - **Source address:**
     ```text
     </^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp|webmanifest)$)([^.]+$)/>
     ```
   - **Target address:** `/index.html`
   - **Type:** `200 (Rewrite)`
5. Click **Save**.

---

## 7. Live Verification Steps (Post-Deploy)

Test these directly on `https://<branch>.<app-id>.amplifyapp.com`:

1. **Auth Sign-In & Sign-Out:**
   - Sign in with Email/Password, Google, or a configured test phone number.
   - Confirm session persists on reload and **Sign Out** returns cleanly to the auth screen.
2. **Firestore Reads & Writes:**
   - Check role status / onboarding (`roleRequests` read & `requestRole` callable).
   - Create or toggle a reminder and verify persistence via Firebase backend (`saveReminder` / `listSeniorRemindersAndOccurrences`).
   - Run a voice turn or check saved history (`listConversations` / `listScanHistory`).
3. **Role-Based Senior & Guardian Access:**
   - As a **Senior** test account: open **Profile → Family & Guardians**, generate a scoped guardian invite, and test revocation.
   - As a **Guardian** test account: redeem a valid invite and verify scoped access only.
4. **SPA Page Refresh Routing:**
   - Visit and press browser **Refresh (`F5` / pull-to-refresh)** on each URL:
     - `/guardian`
     - `/reminders`
     - `/telegram`
     - `/onboarding`
   - Confirm HTTP 200 (no 404 page) and the expected view loads.
5. **Mobile Layout Check:**
   - Verify on a mobile viewport (360×780 / 390×844) that Home, Camera, and Profile tabs remain responsive and readable.

