# Paliato taste engine (`taste-engine/1.0.0`)

Code: `savora/apps/api/src/services/taste/`. Deterministic: the same answers and evidence always give the same profile. No model is involved in any number.

## Scales
- Every flavour, texture, cuisine and behaviour score is stored on one internal scale, **0–100**. The app shows **0–10** (one decimal).
- Each flavour dimension also has a **confidence, 0–1**. Confidence 0 means *unknown*; it is shown as "Still learning", drawn as a hollow dot on the wheel, and never treated as a midpoint.
- 12 flavour dimensions: acidity, umami, salt, sweet, bitter, richness, chilli heat, smoke & char, aromatic spice, aromatic intensity, clean & mineral, fermentation.

## Inputs
1. **Stated answers** (`TasteAnswers`): food reactions (love 92, like 72, meh 45, dislike 12; "not tried" adds nothing), contrasts (preferred side 82 at weight 0.7, other side 45 at 0.3, "both" 75 at 0.5), cuisines, style, cooking, boundaries. Weighted average per dimension; confidence = 1 − e^(−weight/1.25).
2. **Evidence ledger** (`TasteEvidence`), each row revocable:

| Kind | Weight | Example |
| --- | --- | --- |
| correction | 1.0 (replaces earlier learning for that dimension) | "Adjust this" slider |
| feedback | 0.6 × 12 points | "too sweet" → sweet −12 × 0.6 |
| reaction | 0.3 | Loved a dish: its leading dimensions (≥ 6.5) +10 × 0.3; cuisine +15 × 0.3 |
| context | not taste | "too expensive" → price sensitivity only |

The profile is always **recomputed from scratch** from answers + active evidence, so undoing a row restores the earlier state exactly (tested).

## Guard rails
- One meal never changes the **Culinary Identity**: meal-driven changes count towards identity only when ≥ 3 distinct meals agree, or after a correction.
- A cuisine cannot be pushed below 35 by reactions alone (no lifelong dislike from one dinner).
- "Not tonight" and price comments never change taste.
- Allergies and dietary needs are hard constraints everywhere (recipes, substitutions, pairings, venue menus). Menu items with incomplete ingredient or allergen information are shown under "Ask before ordering", never recommended, for anyone with strict needs.

## Culinary Identity
Seven prototypes (Curious Traditionalist, Restless Explorer, Comfort Keeper, Quiet Connoisseur, Market Cook, Bold Feaster, Slow Host). Weighted nearest prototype over behaviour + flavour; a secondary identity is named when it is within 1.15× the distance. The "why" list quotes the person's own answers.

## Ranking (`rankingConfig.ts`)
- Venues: cuisine .26, flavour fit .16, style .14, budget .14, availability .12, location .10, occasion .08.
- Dishes/recipes: flavour .36, mood .15, feasibility .15, texture .12, preparation .12, novelty .10.
- Reasons are written from the same component scores used to rank, so an explanation can never disagree with the order. Labels: Strong fit / Good fit / Promising / Worth a look; low confidence caps at Promising.

## Recipe variety
Novelty is the **maximum** similarity to any of the last 50 recipes (≥ 0.72 is rejected), plus exact duplicate checks (title key and fingerprint hash) across the full history. If nothing valid and new remains, the app says so and suggests what to change instead of repeating or relaxing a boundary.

## Learning from meals only (James, 23 Dec 2026)
- **No manual edits.** `POST /taste/correct` returns 410. Re-submitting onboarding returns 409 (`genome_locked`). One exception: a single redo within 7 days of the first onboarding (`POST /taste/redo`), which keeps allergies, diet and logged meals. Allergies and diet stay editable at any time (`/dietary`).
- **Hidden scale.** Learning works on a private 0–500 scale per flavour (stored as 0–100 with decimals). People see words ("Strong pull", "More drawn to smoke & char"), never numbers.
- **Per-meal move** (`LEARNING` in `services/taste/profile.ts`): a meal's signal is normalised to −1..1 (a clear comment or food tag = 1; a "loved" reaction ≈ 0.4). Step 3 points of 500 for a flavour's first 10 meals, then 2. If the two previous meals about that flavour moved the same way, the step is boosted ×5/3, reaching the cap. Hard cap 5 points of 500 (1%) per meal. Meals lose half their weight per year (recency).
- **Meal weight** (`mealWeight`): someone else chose it ×0.5; "would order/make it again" agreeing with the reaction ×1.25, disagreeing ×0.75.
- **Tags.** Food tags (too salty, wanted more heat, loved the char…) become feedback evidence. Experience tags (service, setting, noise, value) are stored on the log and never become taste; "too expensive" is budget context.
- **Check-ins.** "Going here" on a place → one "How was it?" 2 hours after the planned time (or 12 hours later). Starting Cook Mode → one "How did it turn out?" 12 hours later unless the meal is logged first. Skip closes it; never asked twice.
