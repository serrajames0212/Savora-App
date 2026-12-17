# Paliato build status

Branch: `claude/paliato-comparison` (from `claude/dreamy-cray-1brzc` @ `9485257`)
Original branch is untouched. Workspace: `savora/` (npm workspaces: `@paliato/web`, `@paliato/api`, `@paliato/shared-types`).

## Baseline (stage 1) — verified 2026-12-17

| Check | Result |
| --- | --- |
| `npm ci` | **Failed**: lockfile still named `@savora/*` packages. Fixed by regenerating lockfile (`npm install`). |
| Prisma generate + `db push` on fresh Postgres 16 | OK (no migrations folder existed) |
| `type-check` web / api | Pass / Pass |
| `npm test --workspace=apps/api` | 18/18 pass (guardrail, fingerprint) |
| `npm run dev` (web :3000, api :4000) | Both start |
| `POST /api/genome/generate` without `ANTHROPIC_API_KEY` | 500 — onboarding cannot finish |
| `POST /api/discovery/city` | 500 without key; with key it asks a model to invent ≤5 venues |
| `POST /api/recipe/generate` | 500 without key |
| `GET /api/recipe/history` | 404 — shadowed by `GET /:id` |

### Five most important problems found
1. **Onboarding dead-ends without the model.** Flavour scores are rewritten by a model (no range check, not reproducible); if the model is down the user can never finish.
2. **Discover invents restaurants.** Model-generated names, max 5, no provider IDs. Restaurant detail looks up a slug inside a city-keyed cache; hearts are local state, so a saved place cannot be reopened on a cold start.
3. **No learning loop.** Meal logs never touch taste data; "evolution" only copies snapshots. Nothing is ranked by code, so nothing can be shown to change.
4. **Dietary safety holes.** Fridge returns a recipe that failed the guardrail on the last attempt; Generate falls back to a "best attempt" regardless of compliance; restaurant dishes are checked by name only.
5. **Variety and ownership bugs.** Novelty uses the *minimum* similarity across history (one distant recipe hides an exact duplicate); favourites and add-from-recipe read recipes without an owner check.

### Build sequence
1. Versioned taste engine (deterministic onboarding mapping, evidence ledger, recompute, ranking config) + onboarding that works offline.
2. Places provider layer (Google Places when keyed, clearly labelled demo fixture otherwise), venue ranking, stable venue IDs, saved places, meal log → feedback → re-rank.
3. Cook engine: mood/context, offline recipe library + model path, validator, novelty, fridge, shopping arithmetic, Cook Mode.
4. Home, reflection, evolution, memory vault, Reserve pricing config, privacy controls.
5. Browser tests at 360/390/768/1440, failure states, clean build.

## Assumptions log
- No paid keys are available in this environment. Everything must run without them; live checks are marked blocked.
