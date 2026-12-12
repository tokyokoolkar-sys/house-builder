# Decisions made for the user

From 2026-12-12 the user handed the rest of the roadmap to an autonomous run. The orchestrator
grills the **advisor**, which stands in for the user's choices. Every decision it makes is listed
here (newest last) and marked "(advisor, for the user)" in SPEC.md, so the user can confirm or
reverse it at the end. Obstacles go in [OBSTACLES.md](OBSTACLES.md).

The user's own standing choices for the run:
- Push each version to `main` once it is verified (this redeploys the demo).
- Go through the whole roadmap. Visual taste and Part B's 20 FPS gate do not block the build;
  the user tests the visuals at the end and we iterate then.
- No budget cap, but lean: small models for workers by default.

## Before the run (confirmed by the user 2026-12-12)

- Floor-height glass is a sliding door for the walker.
- Break apart of a straight-up wall repeat stays refused.
- A wall meeting a locked wall still splits it; dragging a corner shared with a locked wall is refused.
- Save as part leaves hidden and locked objects out; a locked window moves with its wall.
- "Delete level · n locked" on the button.
- An added level may reach into the level above.
- The walker meets what cuts leave.
