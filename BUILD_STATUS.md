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

---

## Final status — 2026-12-17

All five stages are built and pushed on this branch. Nothing was merged; no PR, production migration, live charge or public deploy was made. Base44 was not touched.

### Test evidence (latest runs)
| Check | Result |
| --- | --- |
| API unit tests (`npm test --workspace=apps/api`) | 34/34 pass |
| API journey (`npm run journey --workspace=apps/api`) | 58/58 pass |
| Extra acceptance (`npx tsx scripts/acceptance-extra.ts`) | 20/20 pass (T1–T8 + hard-exclusion trust checks) |
| Browser journey (`apps/web/e2e/journey.ts`) | 15/15 at 360, 390, 768, 1440 (Diner A) and 390 (Diner B) |
| Type-check web / api, `vite build` | Pass |
| Places provider off (`PALIATO_DEMO_PLACES=0`) | 503 "Paliato will not invent restaurants" |

### Acceptance scores (self-scored, fixtures get no live credit)
T1 2 · T2 2 · T3 1 · T4 1 · T5 2 · T6 2 · T7 2 · T8 1 · T9 1 · T10 1 = **15/20**.
Trust: real places **Pending** (no Places key here, demo fixtures are labelled "Demo ·"); dietary **Pass** after fixing a found failure (a vegetarian profile got a steak recipe; boundary terms expanded, regression test added); private accounts **Pass**.
Full evidence is in `Paliato-Claude-vs-Base44.xlsx` (Base44 column left blank; not tested).

### Learning example (Diner A)
Logged a cooked meal, reaction "loved", note "I loved the char but the sauce was too sweet."
- Smoke & char 4.3 → 5.0; Sweetness 1.8 → 1.1; identity unchanged (The Market Cook, needs 3 agreeing meals).
- The reaction nudged Acidity 8.7 → 9.0 and Clean & mineral 9.0 → 9.3; Japanese moved up.
- Each change is listed under Profile → What Paliato learned, with Undo. Monaco top 5 unchanged (one meal is deliberately weak evidence).

### What uses samples vs needs a key
- Places: demo fixture without `GOOGLE_PLACES_API_KEY` (clearly labelled). Live Google Places path is written but **unverified**.
- Recipes: 29-recipe Paliato kitchen library without `ANTHROPIC_API_KEY`; model path (`claude-opus-5-5`) written but **untested live**.
- Reserve: dev plan switch (`PALIATO_DEV_TOOLS=1`, non-production only). Stripe checkout/webhook written but **untested live**; live keys refused outside production.

### Not finished
- No UI to edit shopping-list quantities (API supports it).
- Restricted diets hit honest "nothing fits" failures often because the library is small.
- Community is deferred; Evolution page shows changes only once evidence exists.
- Halal relies on the user sourcing halal meat (stated on recipes).

### Top 3 risks
1. **Real places unverified.** Discover has only run on fixtures; the live provider, city boundary and paging need a Places key and a real check.
2. **Dietary safety by term lists.** Testing found a real hole (steak for a vegetarian). It is fixed and tested, but term coverage needs a review before real users with allergies.
3. **Learning may feel invisible.** One meal barely moves venue rankings, so a beta user may not see a change; the model path and Stripe are also untested live.

### Changed files
162 files vs `9485257`: 52 added, 81 deleted (old genome/insights/mood/fridge routes and old web components), 28 modified. See `git diff --stat 9485257..HEAD`.
Startup, phone walkthrough and migration notes: `docs/SETUP.md`. Engine design: `docs/TASTE_ENGINE.md`.

## Review fixes — 2026-12-18
After James tried it on his phone: Discover city search returned nothing for towns outside an 83-city list (Cannes, Antibes, Saint-Tropez…) and showed no message.
- City search now covers every town with 1,000+ inhabitants (GeoNames), understands "St" for Saint and "Barcelona, Spain", and shows "Looking up places…", "No town matches…" or a connection error instead of nothing.
- Mood now matters more in Cook (a dish's main mood beats a secondary one; ranking 1.1.0). A light courgette toast was wrongly tagged comfort.
- Plainer wording: no developer key names on screen, demo results no longer called "verified", no dead Directions button on demo places.
- Taste Evolution shows the identity name and what moved (e.g. Salt 6.0 → 6.6); dates read "18 Dec, 15:19"; corrections say the value you set.
- Recipes show ½ lime, 1 litre, 2 slices; shopping list has bigger tick boxes and the recipe name on its own line; Reserve usage line fixed for unlimited plans.
- Food reactions in onboarding fit on one row; clickable cards work with keyboard and screen readers; Directions/Reserve/Call are proper links.
Tests: unit 34/34, API journey 58/58, extra acceptance 20/20, browser journey 15/15 at 360/390/1440 (A) and 390 (B).

## Taste Genome learns only from meals — 2026-12-23
Approved by James in the thread. Genome locked (one redo in the first 7 days); hidden capped learning (≤1% of a 0–500 scale per meal, bigger steps only when meals agree, recency decay); restaurant logs ask what you had, did you enjoy it, would you order it again, quick tags, "someone else chose"; "Going here" and recipe check-ins; learning shown in words; privacy note on Your data. Migration `20261223124905_genome_learning_checkins` is additive (new columns with defaults, new `CheckIn` table).
Acceptance T2 changed: chilli heat can no longer be set directly, so the check is now "direct edit refused; four agreeing meals raise heat; one meal moves it ≤0.1; aromatic spice unchanged".
Tests: unit 37/37, API journey 65/65, extra acceptance 21/21, browser journey 15/15 (A 390, B 390, A 360), genome flow script pass.
