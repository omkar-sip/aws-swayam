# Swayam Hackathon Submission Checklist

Use this checklist before final submission to confirm every link, credential, and deployment artifact is ready.

## Live Deployments & Source

- [ ] **AWS Amplify Live URL:** `https://<branch>.<app-id>.amplifyapp.com` *(fill in after Amplify deploy succeeds)*
- [ ] **Firebase App Still Working:** Existing Firebase Hosting URL & Cloud Functions (`asia-south1`) verified live
- [ ] **GitHub Repository URL:** `https://github.com/omkar-sip/aws-swayam` *(confirm latest `main` commit is pushed)*
- [ ] **Amplify Deployment Screenshot:** Capture screenshot showing green **Provision / Build / Deploy** status + live domain in AWS Amplify Console

## Test Accounts (Synthetic Non-Production Only)

> Never use real patient or real personal health data in test accounts or demo recordings.

- [ ] **Test Senior Account:**
  - Auth method / Email or Phone: `______________________________`
  - Password / Test OTP note: `______________________________`
  - Verified role claim: `senior`
- [ ] **Test Guardian Account:**
  - Auth method / Email or Phone: `______________________________`
  - Password / Test OTP note: `______________________________`
  - Verified role claim: `guardian` (linked via senior-approved invite)

## Functional Verification on AWS Amplify URL

- [ ] Amplify domain added to **Firebase Console → Authentication → Settings → Authorized domains**
- [ ] SPA rewrite rule (`200 (Rewrite)` → `/index.html`) saved in **Amplify Console → Hosting → Rewrites and redirects**
- [ ] Sign-in and sign-out work from the AWS Amplify URL
- [ ] Firestore reads and writes succeed from the AWS Amplify URL
- [ ] Senior / Guardian role-based access & invite consent work as expected
- [ ] Direct page refresh works with no 404 on `/guardian`, `/reminders`, `/telegram`, and `/onboarding`
- [ ] Mobile viewport layout verified (3-tab navigation: Home, Camera, Profile)

## Submission Assets

- [ ] **Demo Video Requirement:** Record and verify video (voice check-in, camera scan, reminders, guardian sharing, AWS Amplify live URL)
- [ ] **Hackathon Submission Link Reminder:** Paste AWS Live URL, GitHub repo URL, demo video link, and deployment screenshot into the hackathon portal before deadline

