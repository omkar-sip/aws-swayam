# Hackathon demo runbook

Use the testing URL with `?demo=1`:

https://swayam-sahayak--testing-o1lfuup7.web.app/?demo=1

## Reliable 3-minute flow

1. Open the URL and click **Start demo** if the guided panel is not already visible.
2. Click **Simulate check-in**. Point out that the experience reads the user back and asks for confirmation before saving.
3. Click **Camera example**. Allow camera access, select Prescription / Lab Report / Label, and capture a synthetic document or choose one from Gallery. Show Retake and Save photo; live analysis is not connected.
4. Close the camera with **X**, then click **Sharing choices**. Point out that the user controls sharing purpose-by-purpose and that sharing is off by default.
5. Click **Finish demo**. Close with the privacy promise and the fact that Firebase rules enforce the same boundary server-side.

## What to say

- “Swayam is designed for an older adult who should not have to learn a complicated health app.”
- “Voice is the primary path, but every action has a readable and tappable fallback.”
- “The important innovation is not just AI output; it is confirmation, uncertainty, and consent around the output.”
- “A guardian does not get a broad account role from the browser. Access is granted by trusted server claims and scoped consent.”

## Backup path

If the guided demo panel is closed, use the bottom navigation: Home for the voice card, Camera for live capture and Gallery, and Profile for the Auth/consent surface. Avoid using real health data or spending time on phone reCAPTCHA during judging.

## Current demo boundary

This guided path is explicitly synthetic and does not save real health data. Production App Check registration, authenticated smoke testing, and provider integrations remain separate follow-up gates.
