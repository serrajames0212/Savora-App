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
