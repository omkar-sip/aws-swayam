# Swayam agent rules

Read `docs/PRD.md`, `docs/TASKS.md`, `docs/HANDOFF.md`, and `docs/DECISIONS.md` before work.

- Implement one assigned `SW-*` task at a time; preserve unrelated changes.
- Three bottom tabs only: Home, Camera, Profile.
- The elder controls guardian data sharing; every sensitive action needs verified approval.
- No diagnosis, prescription modifications, medicine substitution, or autonomous purchases.
- Never put AI/Meta keys in the client. Never use real health data in fixtures.
- Use React + Vite + TypeScript + Zustand. Store server truth server-side.
- Run typecheck, tests, and relevant rules tests. Update `TASKS` and `HANDOFF` before stopping.
- When blocked, record the exact reason and wait. Never invent an integration or success.

## Definition of done

An implementation is done only when the relevant acceptance criteria and tests pass, accessible/error states are covered, no secrets or real health data are committed, and the canonical docs record the evidence and exact next task.
